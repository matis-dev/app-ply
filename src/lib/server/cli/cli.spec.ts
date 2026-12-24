import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analysis, gemini, research, settings } from '../../../../tests/samples.ts';
import { analysisSchema, researchSchema } from '../../schemas';
import { agyArgs, parseAgyOutput } from './agy';
import { checkLogin, generate } from './ai';
import { claudeArgs, parseClaudeOutput } from './claude';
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
/** Runs with a search path that holds none of the tools. */
const withoutTools = async <T>(run: () => Promise<T>) => {
	const path = process.env.PATH;
	vi.stubEnv('PATH', folder);
	const result = await run();
	vi.stubEnv('PATH', path);
	return result;
};
const isRunning = (pid: number) => {
	try {
		return process.kill(pid, 0);
	} catch {
		return false;
	}
};

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), 'app-ply-spec-'));
	log = join(folder, 'log.json');
	vi.stubEnv('FAKE_CLI_LOG', log);
	vi.stubEnv('PATH', `${resolve('e2e/bin')}:${process.env.PATH}`);
});
afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(folder, { recursive: true });
});

describe('generate', () => {
	it('returns the validated answer', async () => {
		expect(await generate(task('posting'))).toEqual({ ok: true, data: analysis });
	});
	it('also reads the list-of-events output shape', async () => {
		expect(await generate(task('[[fake:array]]'))).toEqual({ ok: true, data: analysis });
	});
	it.each([
		['rate-limited', 'rate-limited'],
		['no-model', 'model-unavailable'],
		['logged-out', 'not-logged-in'],
		['bad-token', 'not-logged-in'],
		['api-error', 'failed']
	])('reports %s once, without a retry', async (mode, code) => {
		expect(await generate(task(`[[fake:${mode}]]`))).toEqual({ ok: false, code });
		expect(lastCall().calls).toBe(1);
	});
	it('retries once when the answer has the wrong shape', async () => {
		const result = await generate(task('[[fake:bad-shape]]'));
		expect(result).toEqual({ ok: false, code: 'invalid-output' });
		expect(lastCall().calls).toBe(2);
	});
	it('says when the tool is not installed', async () => {
		const result = await withoutTools(() => generate(task('posting')));
		expect(result).toEqual({ ok: false, code: 'not-installed' });
	});
	it('a posting with a shell payload travels on stdin only, never as an argument', async () => {
		const payload = `"; touch ${join(folder, 'pwned')}; $(touch ${join(folder, 'pwned')})`;
		await generate(task(payload));
		expect(lastCall().input).toBe(payload);
		expect(lastCall().args.join(' ')).not.toContain('pwned');
		expect(existsSync(join(folder, 'pwned'))).toBe(false);
	});
	it('never hands an API key to the tool, so runs stay on the subscription', async () => {
		vi.stubEnv('ANTHROPIC_API_KEY', 'placeholder');
		await generate(task('posting'));
		expect(lastCall().key).toBeUndefined();
	});
});

describe('a run that may search', () => {
	it.each([
		['claude', settings],
		['gemini', gemini]
	])('returns the validated answer with %s', async (_name, chosen) => {
		const run = { ...task('posting'), settings: chosen, schema: researchSchema, search: true };
		expect(await generate(run)).toEqual({ ok: true, data: research });
	});
	it('is not repeated after a wrong answer, which would double its time limit', async () => {
		const result = await generate({ ...task('[[fake:bad-shape]]'), search: true });
		expect(result).toEqual({ ok: false, code: 'invalid-output' });
		expect(lastCall().calls).toBe(1);
	});
	it('reaches the tool with the search turned on', async () => {
		await generate({ ...task('posting'), schema: researchSchema, search: true });
		expect(lastCall().args).toContain('WebSearch');
		await generate(task('posting'));
		expect(lastCall().args).not.toContain('WebSearch');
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
	it('allows no tool by name, and with search only the web search', () => {
		expect(args).not.toContain('--allowedTools');
		const tools = args.indexOf('--tools');
		expect(claudeArgs(settings, 'Analyse.', analysisSchema, true)).toEqual([
			...args.slice(0, tools),
			...['--tools', 'WebSearch', '--allowedTools', 'WebSearch'],
			...args.slice(tools + 2)
		]);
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
		expect(await checkLogin('claude', signal)).toEqual({ ok: true, data: true });
	});
	it('reports a logged-out tool, a missing tool, and an unknown reply', async () => {
		vi.stubEnv('FAKE_CLI_LOGGED_OUT', '1');
		expect(await checkLogin('claude', signal)).toEqual({ ok: false, code: 'not-logged-in' });
		expect(await withoutTools(() => checkLogin('claude', signal))).toEqual({
			ok: false,
			code: 'not-installed'
		});
		vi.stubEnv('FAKE_CLI_AUTH_REPLY', 'surprise');
		expect(await checkLogin('claude', signal)).toEqual({ ok: false, code: 'failed' });
	});
});

describe('runCli', () => {
	const args = claudeArgs(settings, 'Analyse.', analysisSchema);
	const started = () => vi.waitFor(() => lastCall().pid, { timeout: 5000 });

	it('works in an empty temporary folder that is removed afterwards', async () => {
		await runCli(fake, args, { input: 'posting', signal, timeoutMs: 5000 });
		expect(lastCall().cwd).toContain('app-ply-cli-');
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
		const [old, fresh, other] = ['app-ply-cli-old', 'app-ply-cli-new', 'other'].map((name) =>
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

describe('Gemini', () => {
	type AgyCall = { calls: number; args: string[]; input: string; agent: string } & {
		cwd: string;
		home: string;
		env: string[];
		pid: number;
	};
	const call = () => JSON.parse(readFileSync(log, 'utf8')) as AgyCall;
	const ask = (prompt: string, signal = task('').signal) =>
		generate({ ...task(prompt), settings: gemini, signal });

	/** The tool gets almost nothing from the environment, so a script in front sets it for the test. */
	const useStandIn = (loginExit = 0) => {
		const script = `#!/bin/sh\nFAKE_CLI_LOG='${log}' FAKE_CLI_LOGIN_EXIT=${loginExit} exec '${resolve('e2e/bin/agy')}' "$@"\n`;
		writeFileSync(join(folder, 'agy'), script, { mode: 0o755 });
		vi.stubEnv('PATH', `${folder}:${process.env.PATH}`);
	};
	beforeEach(() => useStandIn());

	it('returns the validated answer', async () => {
		expect(await ask('posting')).toEqual({ ok: true, data: analysis });
	});
	it('gives the AI no tool except the one that returns the answer', async () => {
		await ask('posting');
		const { agent, args } = call();
		expect(agent).toMatch(/^---\nname: apply\n[^]*\n---\nAnalyse\.\n$/);
		expect(agent).toContain('\ntools: [finish]\nexcludeDefaultComponents: true\n');
		expect(args.slice(0, 2)).toEqual(['--agent', 'apply']);
		expect(args).toContain('--disable-slash-commands');
		expect(args).not.toContain('--dangerously-skip-permissions');
		expect(JSON.parse(args[args.indexOf('--settings') + 1])).toEqual({
			toolPermission: 'strict',
			permissions: {
				allow: [],
				ask: [],
				deny: ['command', 'read_file', 'write_file', 'read_url', 'execute_url', 'mcp'].map(
					(action) => `${action}(*)`
				)
			}
		});
	});
	it('adds the web search, and nothing else, for a run that may search', async () => {
		await ask('posting');
		const { agent, args } = call();
		await generate({ ...task('posting'), settings: gemini, search: true });
		expect(call().agent).toBe(agent.replace('tools: [finish]', 'tools: [search_web, finish]'));
		expect(call().args).toEqual(args);
	});
	it('passes the model, the effort, and the schema', () => {
		const args = agyArgs(gemini, analysisSchema);
		const valueOf = (flag: string) => args[args.indexOf(flag) + 1];
		expect(valueOf('--model')).toBe('gemini-4-neon');
		expect(valueOf('--effort')).toBe('medium');
		expect(JSON.parse(valueOf('--json-schema'))).toMatchObject({ type: 'object' });
	});
	it('a posting with a shell payload travels on stdin only', async () => {
		const payload = `"; touch ${join(folder, 'pwned')}; $(touch ${join(folder, 'pwned')})`;
		await ask(payload);
		expect(call().input).toBe(payload);
		expect(call().args.join(' ') + call().agent).not.toContain('pwned');
		expect(existsSync(join(folder, 'pwned'))).toBe(false);
	});
	it('keeps API keys and everything else in the environment from the tool', async () => {
		vi.stubEnv('GEMINI_API_KEY', 'placeholder');
		vi.stubEnv('AGY_ADC_AUTH', 'placeholder');
		await ask('posting');
		const allowed =
			/^(PATH|HOME|DBUS_SESSION_BUS_ADDRESS|XDG_RUNTIME_DIR|PWD|OLDPWD|SHLVL|_|FAKE_.+)$/;
		expect(call().env.filter((name) => !allowed.test(name))).toEqual([]);
	});
	it.each(['posting', '[[fake:api-error]]'])(
		'deletes the copy that the tool keeps, after "%s"',
		async (prompt) => {
			await ask(prompt);
			expect(call().home).toContain('app-ply-cli-');
			expect(call().home).toBe(call().cwd);
			expect(existsSync(call().home)).toBe(false);
		}
	);
	it('stops the tool and deletes the copy when it is cancelled', async () => {
		const controller = new AbortController();
		const run = ask('[[fake:hang]]', controller.signal);
		const { pid, home } = await vi.waitFor(call, { timeout: 5000 });
		expect(existsSync(home)).toBe(true);
		controller.abort();
		expect(await run).toEqual({ ok: false, code: 'cancelled' });
		await vi.waitFor(() => expect(isRunning(pid)).toBe(false));
		expect(existsSync(home)).toBe(false);
	});
	it.each([
		['rate-limited', 'rate-limited', 1],
		['no-model', 'model-unavailable', 1],
		['api-error', 'failed', 1],
		['no-reason', 'failed', 1],
		['garbage', 'failed', 1],
		['no-answer', 'invalid-output', 2],
		['bad-shape', 'invalid-output', 2]
	])('reports %s as %s after %i run(s)', async (mode, code, calls) => {
		expect(await ask(`[[fake:${mode}]]`)).toEqual({ ok: false, code });
		expect(call().calls).toBe(calls);
	});
	it('names a missing login as the reason of a failed run', async () => {
		useStandIn(1);
		expect(await ask('[[fake:api-error]]')).toEqual({ ok: false, code: 'not-logged-in' });
	});
	it('says when the tool is not installed', async () => {
		const missing = { ok: false, code: 'not-installed' };
		rmSync(join(folder, 'agy'));
		expect(await withoutTools(() => ask('posting'))).toEqual(missing);
		expect(await withoutTools(() => checkLogin('gemini', signal))).toEqual(missing);
	});
	it.each([
		[0, { ok: true, data: true }],
		[1, { ok: false, code: 'not-logged-in' }],
		[2, { ok: false, code: 'failed' }]
	])('reads only the exit code %i of the login check', async (exit, result) => {
		useStandIn(exit);
		expect(await checkLogin('gemini', signal)).toEqual(result);
	});
	it('does not take an answer from a run that failed', () => {
		const stdout = JSON.stringify({ status: 'ERROR', structured_output: analysis });
		const reply = parseAgyOutput({ stdout, exitCode: 0 }, analysisSchema);
		expect(reply).toEqual({ ok: false, code: 'failed' });
	});
});
