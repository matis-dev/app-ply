import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analysis, cvAnswer, facts, letterText, settings } from '../../../tests/samples.ts';
import { POSTING_MAX } from '../schemas';
import * as claude from './cli/claude';
import { runTask } from './tasks';

const { signal } = new AbortController();
const call = (task: string, body: unknown) => runTask(task, body, signal);
const refused = { ok: false, code: 'invalid-request' };
const posting = (text: string) => ({ settings, profile: 'React since 2022', posting: text });

beforeEach(() => {
	vi.stubEnv('PATH', `${resolve('e2e/bin')}:${process.env.PATH}`);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('tasks', () => {
	it('analyses a posting', async () => {
		const reply = await call('analyse', posting('A job'));
		expect(reply).toEqual({ ok: true, data: analysis });
	});
	it('builds a profile', async () => {
		const reply = await call('profile', { settings, sourceText: 'Ada, React' });
		expect(reply).toMatchObject({ ok: true });
	});
	it('confirms the connection without passing on account details', async () => {
		const reply = await call('check', { provider: 'claude' });
		expect(reply).toEqual({ ok: true, data: true });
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
		['an unknown model', { ...posting('A job'), settings: { ...settings, model: '--help' } }]
	])('refuses %s', async (_name, body) => {
		const reply = await call('analyse', body);
		expect(reply).toEqual({ ok: false, code: 'invalid-request' });
	});
	it('hides the details of an unexpected error', async () => {
		vi.spyOn(claude, 'checkLogin').mockRejectedValue(new Error('secret detail'));
		expect(await call('check', { provider: 'claude' })).toEqual({ ok: false, code: 'failed' });
		expect(vi.mocked(console.error).mock.calls.flat().join()).not.toContain('secret');
	});
});

describe('document tasks', () => {
	const writing = { ...posting('A job'), language: 'de' };
	const { company, role, fit } = analysis;
	const letter = { ...writing, analysis: { company, role, fit } };
	const cv = { ...writing, jobs: facts.jobs, skills: facts.skills };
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
	it('refuses an unknown language, an empty request, and an oversized one', async () => {
		expect(await call('letter', { ...letter, language: 'fr' })).toEqual(refused);
		for (const request of [' ', 'x'.repeat(2001)])
			expect(await call('letter', { ...letter, revision: { text: letterText, request } })).toEqual(
				refused
			);
	});
	it('refuses a page that carries HTML of its own or a photo from an address', async () => {
		expect(await call('pdf', { ...page, html: '<b>' })).toEqual(refused);
		expect(await call('pdf', { ...page, photo: 'http://192.168.0.1/x.png' })).toEqual(refused);
	});
	it('answers with a PDF as base64 text, or with the reason why there is none', async () => {
		const reply = await call('pdf', page);
		expect(reply.ok && Buffer.from(String(reply.data), 'base64').toString('latin1')).toMatch(
			/^%PDF-/
		);
		vi.stubEnv('PATH', '/nowhere');
		expect(await call('pdf', page)).toEqual({ ok: false, code: 'chrome-missing' });
	});
});
