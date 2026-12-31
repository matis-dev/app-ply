import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	analysis,
	cvAnswer,
	facts,
	gemini,
	jobs,
	letterText,
	questions,
	questionsFound,
	research,
	settings
} from '../../../tests/samples.ts';
import { analysisReply, DETAILS_MAX, POSTING_MAX, SECTION_MAX } from '../schemas';
import * as ai from './cli/ai';
import { toMatch } from '../jobs';
import { runTask } from './tasks';

const { signal } = new AbortController();
const call = (task: string, body: unknown) => runTask(task, body, signal);
const refused = { ok: false, code: 'invalid-request' };
const posting = (text: string) => ({ settings, profile: 'React since 2022', posting: text });

const { company, role, fit } = analysis;
const letterAnalysis = { company, role, fit };

const questionsBody = {
	settings,
	profile: 'React since 2022',
	analysis: letterAnalysis,
	section: 'Answer only one. Describe a time you changed a product request.'
};
const { text, limit, shared, experience } = questions[0];
const answerBody = {
	...posting('A job'),
	analysis: letterAnalysis,
	question: { text, limit, shared, experience },
	details: 'Sales wanted a pop-up.'
};

beforeEach(() => {
	vi.stubEnv('PATH', `${resolve('e2e/bin')}:${process.env.PATH}`);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('tasks', () => {
	it('analyses a posting, and makes the AI answer for each of its facts', async () => {
		const generate = vi.spyOn(ai, 'generate');
		const reply = await call('analyse', posting('A job'));
		expect(reply).toEqual({ ok: true, data: analysis });
		expect(generate.mock.calls[0][0].schema).toBe(analysisReply);
	});
	it('analyses a posting with or without what the web says', async () => {
		const generate = vi.spyOn(ai, 'generate');
		for (const found of [research, { findings: [] }]) {
			const reply = await call('analyse', { ...posting('A job'), research: found });
			expect(reply).toEqual({ ok: true, data: analysis });
		}
		expect(generate.mock.calls.map(([{ prompt }]) => prompt.includes('Leipzig'))).toEqual([
			true,
			false
		]);
	});
	it.each([settings, gemini])('looks up the company with $provider', async (chosen) => {
		const generate = vi.spyOn(ai, 'generate');
		const reply = await call('research', {
			settings: { ...chosen, effort: 'high' },
			posting: 'A job'
		});
		expect(reply).toEqual({ ok: true, data: research });
		expect(generate.mock.calls[0][0]).toMatchObject({
			search: true,
			settings: { model: chosen.model, effort: 'medium' }
		});
	});
	it('says why a search failed', async () => {
		const reply = await call('research', { settings, posting: '[[fake:rate-limited]]' });
		expect(reply).toEqual({ ok: false, code: 'rate-limited' });
	});
	it.each([settings, gemini])('suggests startups with $provider', async (chosen) => {
		const generate = vi.spyOn(ai, 'generate');
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }));
		const reply = await call('suggest', {
			settings: { ...chosen, effort: 'high' },
			field: 'climate tech, Berlin',
			followed: ['n8n']
		});
		expect(reply).toEqual({
			ok: true,
			data: {
				startups: [
					{
						name: 'Peec AI',
						about: 'Tracks how brands appear in AI search answers.',
						url: 'https://ranking.example/startups-2026',
						website: 'https://peec.ai'
					},
					{
						name: 'VARM',
						about: 'Trains and equips installers for building insulation.',
						url: 'https://ranking.example/climate-berlin',
						website: 'https://varm.earth'
					}
				],
				complete: true
			}
		});
		expect(generate.mock.calls[0][0]).toMatchObject({
			search: true,
			settings: { model: chosen.model, effort: 'medium' }
		});
	});
	it('passes on the reason of a failed suggestion run and asks no system for an empty list', async () => {
		const request = vi.spyOn(globalThis, 'fetch');
		expect(
			await call('suggest', { settings, field: '[[fake:rate-limited]]', followed: [] })
		).toEqual({ ok: false, code: 'rate-limited' });
		vi.spyOn(ai, 'generate').mockResolvedValueOnce({ ok: true, data: { startups: [] } });
		expect(await call('suggest', { settings, field: '', followed: [] })).toEqual({
			ok: true,
			data: { startups: [], complete: true }
		});
		expect(request).not.toHaveBeenCalled();
	});
	it.each([
		['a profile', { settings, field: 'climate', followed: [], profile: 'React since 2022' }],
		['a posting', { settings, field: 'climate', followed: [], posting: 'A job' }],
		['201 letters in field', { settings, field: 'x'.repeat(201), followed: [] }],
		[
			'21 followed names',
			{ settings, field: '', followed: Array.from({ length: 21 }, (_, i) => `Co ${i}`) }
		]
	])('refuses a suggestion request with %s and starts no AI', async (_label, body) => {
		const generate = vi.spyOn(ai, 'generate');
		expect(await call('suggest', body)).toEqual(refused);
		expect(generate).not.toHaveBeenCalled();
	});
	it('never lets a run with the profile search the web', async () => {
		const generate = vi.spyOn(ai, 'generate');
		expect(await call('research', posting('A job'))).toEqual(refused);
		expect(generate).not.toHaveBeenCalled();
		await call('analyse', { ...posting('A job'), research });
		await call('profile', { settings, sourceText: 'Ada, React' });
		await call('cvDetails', { settings, profile: 'React since 2022' });
		await call('letter', { ...posting('A job'), language: 'de', analysis: letterAnalysis });
		await call('cv', {
			...posting('A job'),
			language: 'de',
			length: 'one',
			jobs: facts.jobs,
			skills: facts.skills
		});
		await call('questions', questionsBody);
		await call('answer', answerBody);
		expect(generate.mock.calls.map(([{ search }]) => search)).toEqual(Array(7).fill(undefined));
	});
	it('builds a profile', async () => {
		const reply = await call('profile', { settings, sourceText: 'Ada, React' });
		expect(reply).toMatchObject({ ok: true });
	});
	it.each(['claude', 'gemini'])(
		'confirms the connection to %s without passing on account details',
		async (provider) => {
			expect(await call('check', { provider })).toEqual({ ok: true, data: true });
		}
	);
	it('starts the tool that the settings name', async () => {
		const generate = (chosen: object, marker: string) =>
			call('analyse', { ...posting(`[[fake:${marker}]]`), settings: chosen });
		// Each marker is known to one of the two stand-ins only.
		expect(await generate(gemini, 'garbage')).toEqual({ ok: false, code: 'failed' });
		expect(await generate(settings, 'garbage')).toEqual({ ok: true, data: analysis });
	});
	it('refuses a link into the private network', async () => {
		const reply = await call('posting', { url: 'http://127.0.0.1/' });
		expect(reply).toEqual({ ok: false, code: 'blocked-address' });
	});
	it('answers a failure with its code', async () => {
		const reply = await call('analyse', posting('[[fake:rate-limited]]'));
		expect(reply).toEqual({ ok: false, code: 'rate-limited' });
	});
	it.each(['nope', 'constructor', '__proto__'])('refuses the unknown task %s', async (name) => {
		expect(await call(name, {})).toEqual(refused);
	});
	it.each([
		['a missing body', undefined],
		['an empty posting', posting('  ')],
		['an oversized posting', posting('x'.repeat(POSTING_MAX + 1))],
		[
			'a model of the other provider',
			{ ...posting('A job'), settings: { ...gemini, model: 'opus' } }
		],
		['an unknown model', { ...posting('A job'), settings: { ...settings, model: '--help' } }]
	])('refuses %s', async (_name, body) => {
		const reply = await call('analyse', body);
		expect(reply).toEqual({ ok: false, code: 'invalid-request' });
	});
	it('hides the details of an unexpected error', async () => {
		vi.spyOn(ai, 'checkLogin').mockRejectedValue(new Error('secret detail'));
		expect(await call('check', { provider: 'claude' })).toEqual({ ok: false, code: 'failed' });
		const logged = vi.mocked(console.error).mock.calls.flat().join();
		expect(logged).toContain('[app-ply] check: unexpected error');
		expect(logged).not.toContain('secret');
	});
});

describe('comparing jobs with the profile', () => {
	const batch = toMatch(jobs.map((job) => ({ ...job, isNew: false, text: job.text ?? 'A job' })));
	const match = { settings, profile: 'React since 2022', jobs: batch };

	it.each([settings, gemini])('rates them with $provider, without any tool', async (chosen) => {
		const generate = vi.spyOn(ai, 'generate');
		const reply = await call('match', { ...match, settings: chosen });
		expect(reply).toMatchObject({
			ok: true,
			data: { ratings: [{ id: 'job-1', fit: 'good' }, { fit: 'possible' }, { fit: 'poor' }] }
		});
		expect(generate.mock.calls[0][0].search).toBeUndefined();
	});
	it('says why it failed', async () => {
		const hostile = [{ ...batch[0], text: '[[fake:rate-limited]]' }];
		expect(await call('match', { ...match, jobs: hostile })).toEqual({
			ok: false,
			code: 'rate-limited'
		});
	});
	it.each([
		['no jobs', []],
		['more than 25 jobs', Array(26).fill(batch[0])],
		['an id chosen by a board', [{ ...batch[0], id: 'jobicy-33' }]],
		['a job without a text', [{ ...batch[0], text: '' }]],
		['a link, which no rating needs', [{ ...batch[0], url: 'https://jobs.example/' }]]
	])('refuses %s', async (_name, chosen) => {
		expect(await call('match', { ...match, jobs: chosen })).toEqual(refused);
	});
	it('sends the profile to no job board', async () => {
		const request = vi.spyOn(globalThis, 'fetch');
		await call('match', match);
		expect(await call('jobTexts', { ids: [jobs[0].id], profile: 'React' })).toEqual(refused);
		expect(request).not.toHaveBeenCalled();
	});
	it('refuses invalid company preview and oversized company search requests without fetching', async () => {
		const request = vi.spyOn(globalThis, 'fetch');
		for (const system of ['ashby', 'personio', 'greenhouse', 'recruitee'] as const) {
			for (const slug of ['a.b', 'a/b', 'a@b', 'a%2Fb', '..', '-n8n']) {
				expect(await call('company', { system, slug }), `${system}:${slug}`).toEqual(refused);
				expect(
					await call('jobs', {
						titles: ['Developer'],
						remoteGermany: true,
						remoteEurope: false,
						hours: 'any',
						noAgencies: false,
						companies: [{ system, slug, name: 'Bad' }]
					}),
					`jobs:${system}:${slug}`
				).toEqual(refused);
			}
		}
		for (const body of [
			{ system: 'other', slug: 'n8n' },
			{ system: 'ashby', slug: 'n8n', extra: 1 }
		])
			expect(await call('company', body), JSON.stringify(body)).toEqual(refused);
		const twentyOne = Array.from({ length: 21 }, (_, index) => ({
			system: 'ashby',
			slug: `co-${index}`,
			name: `Co ${index}`
		}));
		expect(
			await call('jobs', {
				titles: ['Developer'],
				remoteGermany: true,
				remoteEurope: false,
				hours: 'any',
				noAgencies: false,
				companies: twentyOne
			})
		).toEqual(refused);
		expect(request).not.toHaveBeenCalled();
	});
});

describe('document tasks', () => {
	const writing = { ...posting('A job'), language: 'de' };
	const letter = { ...writing, analysis: letterAnalysis };
	const cv = { ...writing, length: 'one', jobs: facts.jobs, skills: facts.skills };
	const { name, title, contact } = facts;
	const page = {
		type: 'letter',
		language: 'de',
		template: 'styled',
		content: { name, title, contact, ...letterText }
	};

	it('reads the CV details, without inventing ids', async () => {
		const reply = await call('cvDetails', { settings, profile: 'React since 2022' });
		expect(reply).toMatchObject({ ok: true, data: { name: facts.name } });
		expect(JSON.stringify(reply)).not.toContain('job-a');
	});
	it('writes a letter and a CV, and revises them', async () => {
		expect(await call('letter', letter)).toEqual({ ok: true, data: letterText });
		expect(await call('cv', cv)).toEqual({ ok: true, data: cvAnswer });
		const request = 'Mention the reviews.';
		const revised = await call('letter', { ...letter, revision: { text: letterText, request } });
		expect(revised).not.toEqual({ ok: true, data: letterText });
		const revisedCv = await call('cv', { ...cv, revision: { text: cvAnswer, request } });
		expect(revisedCv).not.toEqual({ ok: true, data: cvAnswer });
	});
	it('keeps the salary and the other facts of the posting out of the letter run', async () => {
		const generate = vi.spyOn(ai, 'generate');
		const { postingFacts, asksFor } = analysis;
		for (const extra of [{ postingFacts }, { asksFor }]) {
			const body = { ...letter, analysis: { ...letterAnalysis, ...extra } };
			expect(await call('letter', body)).toEqual(refused);
		}
		expect(generate).not.toHaveBeenCalled();
	});
	it('tells the AI how long the CV may be', async () => {
		const generate = vi.spyOn(ai, 'generate');
		for (const length of ['one', 'more']) await call('cv', { ...cv, length });
		expect(generate.mock.calls.map(([{ system }]) => system.includes('one page'))).toEqual([
			true,
			false
		]);
		expect(await call('cv', { ...cv, length: 'two' })).toEqual(refused);
	});
	it('refuses an unknown language, web findings, an empty request, and an oversized one', async () => {
		expect(await call('letter', { ...letter, language: 'fr' })).toEqual(refused);
		expect(await call('letter', { ...letter, research })).toEqual(refused);
		expect(await call('cv', { ...cv, research })).toEqual(refused);
		for (const request of [' ', 'x'.repeat(2001)])
			expect(await call('letter', { ...letter, revision: { text: letterText, request } })).toEqual(
				refused
			);
	});
	it('refuses a page that carries HTML of its own, an unknown template, or a photo from an address', async () => {
		expect(await call('pdf', [{ ...page, html: '<b>' }])).toEqual(refused);
		expect(await call('pdf', [{ ...page, template: 'modern' }])).toEqual(refused);
		expect(await call('pdf', [{ ...page, photo: 'http://192.168.0.1/x.png' }])).toEqual(refused);
		expect(await call('pdf', [])).toEqual(refused);
		expect(await call('pdf', [page, page, page])).toEqual(refused);
		expect(await call('pdf', page)).toEqual(refused);
		expect(await call('pdf', [page, { ...page, template: 'modern' }])).toEqual(refused);
	});
	it('answers with a PDF as base64 text, or with the reason why there is none', async () => {
		const reply = await call('pdf', [page]);
		expect(reply.ok && Buffer.from(String(reply.data), 'base64').toString('latin1')).toMatch(
			/^%PDF-/
		);
		vi.stubEnv('PATH', '/nowhere');
		expect(await call('pdf', [page])).toEqual({ ok: false, code: 'chrome-missing' });
	});
});

describe('questions of a form', () => {
	it.each([settings, gemini])('lists them and writes an answer with $provider', async (chosen) => {
		expect(await call('questions', { ...questionsBody, settings: chosen })).toEqual({
			ok: true,
			data: questionsFound
		});
		const written = await call('answer', { ...answerBody, settings: chosen });
		expect(written).toMatchObject({ ok: true, data: { answer: expect.any(String) as string } });
		const revision = { text: 'Old answer', request: 'Shorter, please.' };
		const revised = await call('answer', { ...answerBody, settings: chosen, revision });
		expect(revised).toMatchObject({ ok: true });
		expect(revised).not.toEqual(written);
	});
	it('says why it failed', async () => {
		const failed = { ok: false, code: 'rate-limited' };
		const section = '[[fake:rate-limited]]';
		expect(await call('questions', { ...questionsBody, section })).toEqual(failed);
		expect(await call('answer', { ...answerBody, details: section })).toEqual(failed);
	});
	it('refuses private notes, web findings, and texts that are empty or too long, and starts no AI', async () => {
		const generate = vi.spyOn(ai, 'generate');
		for (const extra of [
			{ notes: 'Private' },
			{ research },
			{ section: ' ' },
			{ section: 'x'.repeat(SECTION_MAX + 1) }
		])
			expect(await call('questions', { ...questionsBody, ...extra })).toEqual(refused);
		for (const extra of [
			{ notes: 'Private' },
			{ research },
			{ question: questions[0] },
			{ details: 'x'.repeat(DETAILS_MAX + 1) },
			{ revision: { text: 'Old answer', request: ' ' } }
		])
			expect(await call('answer', { ...answerBody, ...extra })).toEqual(refused);
		expect(generate).not.toHaveBeenCalled();
	});
});
