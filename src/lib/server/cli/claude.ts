import { z } from 'zod';
import { fail, type Result } from '../../errors';
import type { SettingsOf, Task } from './ai';
import { parseJson, runCli, type CliOutput } from './run-cli';

const RUN_TIMEOUT_MS = 5 * 60_000;
const SEARCH_TIMEOUT_MS = 2 * 60_000;
const CHECK_TIMEOUT_MS = 20_000;

/**
 * Why each flag is here: docs/spikes/cli-bridge.md. `--tools ""` is what makes postings safe. A
 * search has to be allowed as well, or the tool refuses each one.
 */
export function claudeArgs(
	settings: SettingsOf<'claude'>,
	system: string,
	schema: z.ZodType,
	search = false
): string[] {
	const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(schema) };
	delete jsonSchema.$schema; // The CLI rejects this key.
	return [
		'-p',
		'--output-format',
		'json',
		'--json-schema',
		JSON.stringify(jsonSchema),
		'--tools',
		...(search ? ['WebSearch', '--allowedTools', 'WebSearch'] : ['']),
		'--strict-mcp-config',
		'--setting-sources',
		'',
		'--disable-slash-commands',
		'--no-session-persistence',
		'--system-prompt',
		system,
		'--model',
		settings.model,
		'--effort',
		settings.effort
	];
}

const resultEvent = z.object({
	type: z.literal('result'),
	is_error: z.boolean(),
	subtype: z.string().optional(),
	result: z.string().optional(),
	api_error_status: z.number().nullish(),
	structured_output: z.unknown().optional()
});

/** `subtype` says "success" even on failed runs, so only `is_error` counts. */
export function parseClaudeOutput<T>({ stdout }: CliOutput, schema: z.ZodType<T>): Result<T> {
	const event = [parseJson(stdout)]
		.flat()
		.map((item) => resultEvent.safeParse(item).data)
		.find((item) => item !== undefined);
	if (!event) return fail('failed');
	if (event.is_error) {
		if (event.api_error_status === 429) return fail('rate-limited');
		if (event.api_error_status === 404) return fail('model-unavailable');
		if (event.api_error_status === 401 || event.result?.startsWith('Not logged in'))
			return fail('not-logged-in');
		return fail(event.subtype?.includes('structured_output') ? 'invalid-output' : 'failed');
	}
	const output = schema.safeParse(event.structured_output);
	return output.success ? { ok: true, data: output.data } : fail('invalid-output');
}

export async function run<T>(task: Task<T, SettingsOf<'claude'>>): Promise<Result<T>> {
	const { settings, system, prompt, schema, signal, search } = task;
	const reply = await runCli('claude', claudeArgs(settings, system, schema, search), {
		input: prompt,
		signal,
		timeoutMs: search ? SEARCH_TIMEOUT_MS : RUN_TIMEOUT_MS
	});
	return reply.ok ? parseClaudeOutput(reply.data, schema) : reply;
}

/** Reads only `loggedIn`: the rest of the reply holds the account's email and organisation. */
export async function checkLogin(signal: AbortSignal): Promise<Result<true>> {
	const run = await runCli('claude', ['auth', 'status', '--json'], {
		signal,
		timeoutMs: CHECK_TIMEOUT_MS
	});
	if (!run.ok) return run;
	const status = z.object({ loggedIn: z.boolean() }).safeParse(parseJson(run.data.stdout));
	if (!status.success) return fail('failed');
	return status.data.loggedIn ? { ok: true, data: true } : fail('not-logged-in');
}
