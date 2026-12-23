import type { z } from 'zod';
import type { Result } from '../../errors';
import type { ProviderId } from '../../providers';
import type { Settings } from '../../schemas';
import * as agy from './agy';
import * as claude from './claude';

export type Task<T, Chosen extends Settings = Settings> = {
	settings: Chosen;
	system: string;
	prompt: string;
	schema: z.ZodType<T>;
	signal: AbortSignal;
	/** Lets the AI search the web. Only for a prompt without the profile: searches can leak it. */
	search?: boolean;
};
export type SettingsOf<Id extends ProviderId> = Extract<Settings, { provider: Id }>;

function run<T>({ settings, ...task }: Task<T>): Promise<Result<T>> {
	return settings.provider === 'gemini'
		? agy.run({ settings, ...task })
		: claude.run({ settings, ...task });
}

/**
 * One run, plus a single retry when the answer does not match the schema. A search gets no retry:
 * the analysis waits for it and also works without it.
 */
export async function generate<T>(task: Task<T>): Promise<Result<T>> {
	const first = await run(task);
	return !first.ok && first.code === 'invalid-output' && !task.search ? run(task) : first;
}

export const checkLogin = (provider: ProviderId, signal: AbortSignal) =>
	(provider === 'gemini' ? agy : claude).checkLogin(signal);
