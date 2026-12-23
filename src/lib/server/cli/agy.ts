import { z } from 'zod';
import { fail, type Result } from '../../errors';
import type { SettingsOf, Task } from './ai';
import { parseJson, runCli, type CliOutput } from './run-cli';

const RUN_TIMEOUT_MS = 5 * 60_000;
const SEARCH_TIMEOUT_MS = 2 * 60_000;
const CHECK_TIMEOUT_MS = 20_000;

/** Where the tool looks for agents, seen from its working folder. */
const AGENT_FILE = '.agents/agents/apply.md';

/**
 * An agent without tools is what makes postings safe; only the company research may search the web.
 * `finish` delivers the answer; without it there is none. The system prompt is always our own text.
 */
const agentFile = (system: string, search = false) => `---
name: apply
description: Answers from the given text only.
mainAgent: true
subagent: false
tools: [${search ? 'search_web, ' : ''}finish]
excludeDefaultComponents: true
---
${system}
`;

/**
 * The second layer, in case an update changes what an agent may do. It cannot stop web searches:
 * no rule for them works, and `google_search(*)` is accepted but has no effect.
 */
const LOCKDOWN = {
	toolPermission: 'strict',
	permissions: {
		allow: [],
		ask: [],
		deny: ['command(*)', 'read_file(*)', 'write_file(*)', 'read_url(*)', 'execute_url(*)', 'mcp(*)']
	}
};

/** Why each flag is here: docs/spikes/cli-bridge.md. */
export const agyArgs = (settings: SettingsOf<'gemini'>, schema: z.ZodType): string[] => [
	'--agent',
	'apply',
	'--settings',
	JSON.stringify(LOCKDOWN),
	'--json-schema',
	JSON.stringify(z.toJSONSchema(schema)),
	'--output-format',
	'json',
	'--model',
	settings.model,
	'--effort',
	settings.effort,
	'--disable-slash-commands',
	'--no-server'
];

const replySchema = z.object({
	status: z.string(),
	error: z.string().optional(),
	structured_output: z.unknown().optional()
});

export function parseAgyOutput<T>({ stdout }: CliOutput, schema: z.ZodType<T>): Result<T> {
	const reply = replySchema.safeParse(parseJson(stdout)).data;
	if (!reply) return fail('failed');
	if (reply.status !== 'SUCCESS') {
		const error = reply.error ?? '';
		if (error.startsWith('invalid model selection')) return fail('model-unavailable');
		// Assumed: this failure has not been seen yet.
		return fail(/quota|(usage|rate) limit|\b429\b/i.test(error) ? 'rate-limited' : 'failed');
	}
	const output = schema.safeParse(reply.structured_output);
	return output.success ? { ok: true, data: output.data } : fail('invalid-output');
}

export async function run<T>(task: Task<T, SettingsOf<'gemini'>>): Promise<Result<T>> {
	const { settings, system, prompt, schema, signal, search } = task;
	const reply = await runCli('agy', agyArgs(settings, schema), {
		input: prompt,
		files: { [AGENT_FILE]: agentFile(system, search) },
		ownHome: true,
		signal,
		timeoutMs: search ? SEARCH_TIMEOUT_MS : RUN_TIMEOUT_MS
	});
	if (!reply.ok) return reply;
	const result = parseAgyOutput(reply.data, schema);
	if (result.ok || result.code !== 'failed') return result;
	// How a run reports a missing login is not known, so the tool is asked.
	const login = await checkLogin(signal);
	return login.ok ? result : login;
}

/** Reads only the exit code: the text holds the account's email. */
export async function checkLogin(signal: AbortSignal): Promise<Result<true>> {
	const reply = await runCli('agy', ['login', '--status'], {
		ownHome: true,
		signal,
		timeoutMs: CHECK_TIMEOUT_MS
	});
	if (!reply.ok) return reply;
	if (reply.data.exitCode === 0) return { ok: true, data: true };
	return fail(reply.data.exitCode === 1 ? 'not-logged-in' : 'failed');
}
