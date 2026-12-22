import type { z } from 'zod';
import { fail, type Result } from '../errors';
import {
	analyseRequest,
	analysisSchema,
	builtProfileSchema,
	checkRequest,
	cvDetailsRequest,
	cvFactsReply,
	cvReply,
	cvRequest,
	fetchRequest,
	letterReply,
	letterRequest,
	pageSchema,
	profileRequest
} from '../schemas';
import { checkLogin, generate } from './cli/ai';
import { fetchPosting } from './fetch-posting';
import {
	analysisPrompt,
	analysisSystem,
	cvDetailsPrompt,
	cvDetailsSystem,
	cvPrompt,
	cvSystem,
	letterPrompt,
	letterSystem,
	profilePrompt,
	profileSystem
} from './prompts';
import { renderPdf } from './render-pdf';

/** Ties a task to the schema its input must pass before anything runs. */
const task =
	<Body>(
		schema: z.ZodType<Body>,
		run: (body: Body, signal: AbortSignal) => Promise<Result<unknown>>
	) =>
	(input: unknown, signal: AbortSignal) => {
		const body = schema.safeParse(input);
		return body.success ? run(body.data, signal) : Promise.resolve(fail('invalid-request'));
	};

/** Everything the extension may ask the helper to do. */
const tasks = {
	check: task(checkRequest, ({ provider }, signal) => checkLogin(provider, signal)),
	posting: task(fetchRequest, ({ url }, signal) => fetchPosting(url, { signal })),
	profile: task(profileRequest, ({ settings, sourceText }, signal) =>
		generate({
			settings,
			system: profileSystem,
			prompt: profilePrompt(sourceText),
			schema: builtProfileSchema,
			signal
		})
	),
	analyse: task(analyseRequest, ({ settings, profile, posting }, signal) =>
		generate({
			settings,
			system: analysisSystem,
			prompt: analysisPrompt(profile, posting),
			schema: analysisSchema,
			signal
		})
	),
	cvDetails: task(cvDetailsRequest, ({ settings, profile }, signal) =>
		generate({
			settings,
			system: cvDetailsSystem,
			prompt: cvDetailsPrompt(profile),
			schema: cvFactsReply,
			signal
		})
	),
	letter: task(letterRequest, ({ settings, ...input }, signal) =>
		generate({
			settings,
			system: letterSystem,
			prompt: letterPrompt(input),
			schema: letterReply,
			signal
		})
	),
	cv: task(cvRequest, ({ settings, ...input }, signal) =>
		generate({ settings, system: cvSystem, prompt: cvPrompt(input), schema: cvReply, signal })
	),
	/** The PDF travels as base64 text. */
	pdf: task(pageSchema, async (page, signal) => {
		const pdf = await renderPdf(page, signal);
		return pdf.ok ? { ok: true, data: pdf.data.toString('base64') } : pdf;
	})
};
export type TaskName = keyof typeof tasks;

const isTask = (name: string): name is TaskName => Object.hasOwn(tasks, name);

export async function runTask(
	name: string,
	body: unknown,
	signal: AbortSignal
): Promise<Result<unknown>> {
	if (!isTask(name)) return fail('invalid-request');
	try {
		return await tasks[name](body, signal);
	} catch {
		// The error may quote the posting or the profile, so only the fact is logged.
		console.error(`[apply] ${name}: unexpected error`);
		return fail('failed');
	}
}
