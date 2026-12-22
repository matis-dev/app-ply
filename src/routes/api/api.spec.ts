import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analysis, settings } from '../../../tests/samples.ts';
import { POSTING_MAX } from '#lib/schemas.ts';
import { respond } from '#lib/server/respond.ts';
import { z } from 'zod';
import { POST as analyse } from './ai/analyse/+server';
import { POST as buildProfile } from './ai/profile/+server';
import { POST as fetchPosting } from './posting/fetch/+server';
import { POST as check } from './provider/check/+server';

const request = (body: unknown) =>
	new Request('http://localhost/api/x', {
		method: 'POST',
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});
async function call<Event>(handler: (event: Event) => Response | Promise<Response>, body: unknown) {
	const response = await handler({ request: request(body) } as Event);
	return { status: response.status, body: (await response.json()) as unknown };
}
const posting = (text: string) => ({ settings, profile: 'React since 2022', posting: text });

beforeEach(() => {
	vi.stubEnv('PATH', `${resolve('e2e/bin')}:${process.env.PATH}`);
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('endpoints', () => {
	it('analyses a posting', async () => {
		const reply = await call(analyse, posting('A job'));
		expect(reply).toEqual({ status: 200, body: { ok: true, data: analysis } });
	});
	it('builds a profile', async () => {
		const reply = await call(buildProfile, { settings, sourceText: 'Ada, React' });
		expect(reply).toMatchObject({ status: 200, body: { ok: true } });
	});
	it('confirms the connection without passing on account details', async () => {
		const reply = await call(check, { provider: 'claude' });
		expect(reply).toEqual({ status: 200, body: { ok: true, data: true } });
	});
	it('refuses a link into the private network', async () => {
		const reply = await call(fetchPosting, { url: 'http://127.0.0.1/' });
		expect(reply).toEqual({ status: 502, body: { ok: false, code: 'blocked-address' } });
	});
	it('answers a failure with its code and logs no posting text', async () => {
		const reply = await call(analyse, posting('[[fake:rate-limited]] secret text'));
		expect(reply).toEqual({ status: 502, body: { ok: false, code: 'rate-limited' } });
		expect(vi.mocked(console.warn).mock.calls.flat().join()).not.toContain('secret');
	});
	it.each([
		['broken JSON', '{'],
		['an empty posting', posting('  ')],
		['an oversized posting', posting('x'.repeat(POSTING_MAX + 1))],
		['an unknown model', { ...posting('A job'), settings: { ...settings, model: '--help' } }]
	])('refuses %s', async (_name, body) => {
		const reply = await call(analyse, body);
		expect(reply).toEqual({ status: 400, body: { ok: false, code: 'invalid-request' } });
	});
	it('hides the details of an unexpected error', async () => {
		const response = await respond(request({}), z.object({}), () =>
			Promise.reject(new Error('secret detail'))
		);
		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({ ok: false, code: 'failed' });
		expect(vi.mocked(console.error).mock.calls.flat().join()).not.toContain('secret');
	});
});
