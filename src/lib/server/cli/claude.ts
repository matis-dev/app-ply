import { z } from 'zod';
import { fail, type Result } from '../../errors';
import type { Settings } from '../../schemas';
import { runCli, type CliOutput } from './run-cli';

const RUN_TIMEOUT_MS = 5 * 60_000;
const CHECK_TIMEOUT_MS = 20_000;

/** Why each flag is here: docs/spikes/cli-bridge.md. `--tools ""` is what makes postings safe. */
export function claudeArgs(settings: Settings, system: string, schema: z.ZodType): string[] {
	const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(schema) };
	delete jsonSchema.$schema; // The CLI rejects this key.
	return [
		'-p',
		'--output-format',
		'json',
		'--json-schema',
		JSON.stringify(jsonSchema),
		'--tools',
		'',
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

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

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

export type Task<T> = {
	settings: Settings;
	system: string;
	prompt: string;
	schema: z.ZodType<T>;
	signal: AbortSignal;
};

/** One run, plus a single retry when the answer does not match the schema. */
export async function generate<T>(task: Task<T>, bin = 'claude'): Promise<Result<T>> {
	const once = async () => {
		const run = await runCli(bin, claudeArgs(task.settings, task.system, task.schema), {
			input: task.prompt,
			signal: task.signal,
			timeoutMs: RUN_TIMEOUT_MS
		});
		return run.ok ? parseClaudeOutput(run.data, task.schema) : run;
	};
	const first = await once();
	return !first.ok && first.code === 'invalid-output' ? once() : first;
}

/** Reads only `loggedIn`: the rest of the reply holds the account's email and organisation. */
export async function checkLogin(signal: AbortSignal, bin = 'claude'): Promise<Result<true>> {
	const run = await runCli(bin, ['auth', 'status', '--json'], {
		signal,
		timeoutMs: CHECK_TIMEOUT_MS
	});
	if (!run.ok) return run;
	const status = z.object({ loggedIn: z.boolean() }).safeParse(parseJson(run.data.stdout));
	if (!status.success) return fail('failed');
	return status.data.loggedIn ? { ok: true, data: true } : fail('not-logged-in');
}
