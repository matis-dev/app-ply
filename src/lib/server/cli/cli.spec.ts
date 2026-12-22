import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analysis, settings } from '../../../../tests/samples.ts';
import { analysisSchema } from '../../schemas';
import { checkLogin, claudeArgs, generate, parseClaudeOutput } from './claude';
import { runCli } from './run-cli';

const fake = resolve('e2e/bin/claude');
const signal = new AbortController().signal;
let folder: string;
let log: string;

type Call = {
	calls: number;
	args: string[];
	input: string;
	cwd: string;
	pid: number;
	key?: string;
};
const lastCall = () => JSON.parse(readFileSync(log, 'utf8')) as Call;
const task = (prompt: string) => ({
	settings,
	system: 'Analyse.',
	prompt,
	schema: analysisSchema,
	signal
});
const isRunning = (pid: number) => {
	try {
		return process.kill(pid, 0);
	} catch {
		return false;
	}
};

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), 'apply-spec-'));
	log = join(folder, 'log.json');
	vi.stubEnv('FAKE_CLI_LOG', log);
});
afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(folder, { recursive: true });
});

describe('generate', () => {
	it('returns the validated answer', async () => {
		expect(await generate(task('posting'), fake)).toEqual({ ok: true, data: analysis });
	});
	it('also reads the list-of-events output shape', async () => {
		expect(await generate(task('[[fake:array]]'), fake)).toEqual({ ok: true, data: analysis });
	});
	it.each([
		['rate-limited', 'rate-limited'],
		['no-model', 'model-unavailable'],
		['logged-out', 'not-logged-in'],
		['bad-token', 'not-logged-in'],
		['api-error', 'failed']
	])('reports %s once, without a retry', async (mode, code) => {
		expect(await generate(task(`[[fake:${mode}]]`), fake)).toEqual({ ok: false, code });
		expect(lastCall().calls).toBe(1);
	});
	it('retries once when the answer has the wrong shape', async () => {
		const result = await generate(task('[[fake:bad-shape]]'), fake);
		expect(result).toEqual({ ok: false, code: 'invalid-output' });
		expect(lastCall().calls).toBe(2);
	});
	it('says when the tool is not installed', async () => {
		const result = await generate(task('posting'), 'no-such-tool-here');
		expect(result).toEqual({ ok: false, code: 'not-installed' });
	});
	it('a posting with a shell payload travels on stdin only, never as an argument', async () => {
		const payload = `"; touch ${join(folder, 'pwned')}; $(touch ${join(folder, 'pwned')})`;
		await generate(task(payload), fake);
		expect(lastCall().input).toBe(payload);
		expect(lastCall().args.join(' ')).not.toContain('pwned');
		expect(existsSync(join(folder, 'pwned'))).toBe(false);
	});
	it('never hands an API key to the tool, so runs stay on the subscription', async () => {
		vi.stubEnv('ANTHROPIC_API_KEY', 'placeholder');
		await generate(task('posting'), fake);
		expect(lastCall().key).toBeUndefined();
	});
});

describe('claudeArgs', () => {
	const args = claudeArgs(settings, 'Analyse.', analysisSchema);
	const valueOf = (flag: string) => args[args.indexOf(flag) + 1];

	it('runs with every tool, MCP server, setting, and slash command turned off', () => {
		expect(args).toContain('--tools');
		expect(valueOf('--tools')).toBe('');
		expect(args).toContain('--setting-sources');
		expect(valueOf('--setting-sources')).toBe('');
		expect(args).toContain('--strict-mcp-config');
		expect(args).toContain('--disable-slash-commands');
		expect(args).toContain('--no-session-persistence');
		expect(args).not.toContain('--bare');
	});
	it('passes the model, the effort, and a schema without $schema', () => {
		expect(valueOf('--model')).toBe('sonnet');
		expect(valueOf('--effort')).toBe('medium');
		const schema = JSON.parse(valueOf('--json-schema')) as Record<string, unknown>;
		expect(schema.type).toBe('object');
		expect(schema).not.toHaveProperty('$schema');
	});
});

describe('parseClaudeOutput', () => {
	const parse = (stdout: string) => parseClaudeOutput({ stdout, exitCode: 1 }, analysisSchema);

	it('treats empty or unknown output as a failure', () => {
		expect(parse('')).toEqual({ ok: false, code: 'failed' });
		expect(parse('{"type":"system"}')).toEqual({ ok: false, code: 'failed' });
	});
	it('does not trust "success" on a failed run', () => {
		const event = { type: 'result', subtype: 'success', is_error: true };
		expect(parse(JSON.stringify(event))).toEqual({ ok: false, code: 'failed' });
	});
	it('counts a failed structured answer as invalid output', () => {
		const subtype = 'error_max_structured_output_retries';
		const event = { type: 'result', subtype, is_error: true };
		expect(parse(JSON.stringify(event))).toEqual({ ok: false, code: 'invalid-output' });
		expect(parse(JSON.stringify({ type: 'result', is_error: true }))).toEqual({
			ok: false,
			code: 'failed'
		});
	});
});

describe('checkLogin', () => {
	it('confirms a login', async () => {
		expect(await checkLogin(signal, fake)).toEqual({ ok: true, data: true });
	});
	it('reports a logged-out tool, a missing tool, and an unknown reply', async () => {
		vi.stubEnv('FAKE_CLI_LOGGED_OUT', '1');
		expect(await checkLogin(signal, fake)).toEqual({ ok: false, code: 'not-logged-in' });
		expect(await checkLogin(signal, 'no-such-tool-here')).toEqual({
			ok: false,
			code: 'not-installed'
		});
		vi.stubEnv('FAKE_CLI_AUTH_REPLY', 'surprise');
		expect(await checkLogin(signal, fake)).toEqual({ ok: false, code: 'failed' });
	});
});

describe('runCli', () => {
	const args = claudeArgs(settings, 'Analyse.', analysisSchema);
	const started = () => vi.waitFor(() => lastCall().pid, { timeout: 5000 });

	it('works in an empty temporary folder that is removed afterwards', async () => {
		await runCli(fake, args, { input: 'posting', signal, timeoutMs: 5000 });
		expect(lastCall().cwd).toContain('apply-cli-');
		expect(existsSync(lastCall().cwd)).toBe(false);
	});
	it('kills the tool when the request is cancelled', async () => {
		const controller = new AbortController();
		const options = { input: '[[fake:hang]]', signal: controller.signal, timeoutMs: 20_000 };
		const run = runCli(fake, args, options);
		const pid = await started();
		controller.abort();
		expect(await run).toEqual({ ok: false, code: 'cancelled' });
		await vi.waitFor(() => expect(isRunning(pid)).toBe(false));
		expect(existsSync(lastCall().cwd)).toBe(false);
	});
	it('removes what an interrupted run left behind, but not the folder of a running one', async () => {
		vi.stubEnv('TMPDIR', folder);
		const [old, fresh, other] = ['apply-cli-old', 'apply-cli-new', 'other'].map((name) =>
			join(folder, name)
		);
		for (const path of [old, fresh, other]) mkdirSync(path);
		const longAgo = new Date(Date.now() - 11 * 60_000);
		for (const path of [old, other]) utimesSync(path, longAgo, longAgo);
		await runCli(fake, ['auth'], { signal, timeoutMs: 5000 });
		expect([old, fresh, other].map(existsSync)).toEqual([false, true, true]);
	});
	it('stops a tool that takes too long', async () => {
		const run = await runCli(fake, args, { input: '[[fake:hang]]', signal, timeoutMs: 700 });
		expect(run).toEqual({ ok: false, code: 'timeout' });
	});
	it('stops a tool that floods its output', async () => {
		const options = { input: '[[fake:flood]]', signal, timeoutMs: 5000, maxBytes: 1000 };
		expect(await runCli(fake, args, options)).toEqual({ ok: false, code: 'invalid-output' });
	});
	it('reports a tool that cannot be started', async () => {
		const run = await runCli(folder, [], { signal, timeoutMs: 5000 });
		expect(run).toEqual({ ok: false, code: 'failed' });
	});
	it('survives a tool that exits without reading its input', async () => {
		const run = await runCli('true', [], {
			input: 'x'.repeat(500_000),
			signal,
			timeoutMs: 5000
		});
		expect(run).toEqual({ ok: true, data: { stdout: '', exitCode: 0 } });
	});
});
