import type { z } from 'zod';
import { fail, type Result } from '../errors';
import {
	analyseRequest,
	analysisReply,
	answerReply,
	answerRequest,
	builtProfileSchema,
	checkRequest,
	companyRequest,
	cvDetailsRequest,
	cvFactsReply,
	cvReply,
	cvRequest,
	fetchRequest,
	jobsRequest,
	jobTextsRequest,
	letterReply,
	letterRequest,
	matchReply,
	matchRequest,
	printSchema,
	profileRequest,
	questionsReply,
	questionsRequest,
	researchRequest,
	researchSchema,
	startupsReply,
	suggestRequest
} from '../schemas';
import { checkLogin, generate } from './cli/ai';
import { fetchPosting } from './fetch-posting';
import { texts } from './jobs/arbeitsagentur';
import { preview } from './jobs/companies';
import { findJobs } from './jobs/find';
import { findLists } from './jobs/lists';
import {
	analysisPrompt,
	analysisSystem,
	answerPrompt,
	answerSystem,
	cvDetailsPrompt,
	cvDetailsSystem,
	cvPrompt,
	cvSystem,
	letterPrompt,
	letterSystem,
	matchPrompt,
	matchSystem,
	profilePrompt,
	profileSystem,
	questionsPrompt,
	questionsSystem,
	researchPrompt,
	researchSystem,
	suggestPrompt,
	suggestSystem
} from './prompts';
import { renderPdf } from './render-pdf';
import { withRealLinks } from './source-links';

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
	/** May search the web, so it never gets the profile. */
	research: task(researchRequest, async ({ settings, posting }, signal) => {
		const reply = await generate({
			// It collects facts and weighs nothing, so more effort would only take longer.
			settings: { ...settings, effort: 'medium' },
			system: researchSystem,
			prompt: researchPrompt(posting),
			schema: researchSchema,
			search: true,
			signal
		});
		return reply.ok
			? { ok: true, data: { findings: await withRealLinks(reply.data.findings, signal) } }
			: reply;
	}),
	/** May search the web, so it never gets the profile. */
	suggest: task(suggestRequest, async ({ settings, field, followed }, signal) => {
		const reply = await generate({
			// It collects names and weighs nothing, so more effort would only take longer.
			settings: { ...settings, effort: 'medium' },
			system: suggestSystem,
			prompt: suggestPrompt(field, followed),
			schema: startupsReply,
			search: true,
			signal
		});
		if (!reply.ok) return reply;
		return findLists(await withRealLinks(reply.data.startups, signal), signal);
	}),
	analyse: task(analyseRequest, ({ settings, profile, posting, research }, signal) =>
		generate({
			settings,
			system: analysisSystem,
			prompt: analysisPrompt(profile, posting, research),
			schema: analysisReply,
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
	cv: task(cvRequest, ({ settings, length, ...input }, signal) =>
		generate({
			settings,
			system: cvSystem(length),
			prompt: cvPrompt(input),
			schema: cvReply,
			signal
		})
	),
	questions: task(questionsRequest, ({ settings, ...input }, signal) =>
		generate({
			settings,
			system: questionsSystem,
			prompt: questionsPrompt(input),
			schema: questionsReply,
			signal
		})
	),
	answer: task(answerRequest, ({ settings, ...input }, signal) =>
		generate({
			settings,
			system: answerSystem,
			prompt: answerPrompt(input),
			schema: answerReply,
			signal
		})
	),
	/** Ask job boards and company job lists. None has a field for the profile, and no AI takes part. */
	company: task(companyRequest, preview),
	jobs: task(jobsRequest, findJobs),
	jobTexts: task(jobTextsRequest, async ({ ids }, signal) => ({
		ok: true,
		data: await texts(ids, signal)
	})),
	match: task(matchRequest, ({ settings, profile, jobs }, signal) =>
		generate({
			settings,
			system: matchSystem,
			prompt: matchPrompt(profile, jobs),
			schema: matchReply,
			signal
		})
	),
	/** The PDF travels as base64 text. */
	pdf: task(printSchema, async (pages, signal) => {
		const pdf = await renderPdf(pages, signal);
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
		console.error(`[app-ply] ${name}: unexpected error`);
		return fail('failed');
	}
}
