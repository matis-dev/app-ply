import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { post } from './api';

const reply = (body: unknown) =>
	vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body))));

afterEach(() => vi.unstubAllGlobals());

describe('post', () => {
	it('returns the data when it matches the schema', async () => {
		reply({ ok: true, data: 'text' });
		expect(await post('/api/x', {}, z.string())).toEqual({ ok: true, data: 'text' });
	});
	it('refuses data of the wrong shape', async () => {
		reply({ ok: true, data: 5 });
		expect(await post('/api/x', {}, z.string())).toEqual({ ok: false, code: 'invalid-output' });
	});
	it('passes a known error code on and replaces an unknown one', async () => {
		reply({ ok: false, code: 'timeout' });
		expect(await post('/api/x', {}, z.string())).toEqual({ ok: false, code: 'timeout' });
		reply({ ok: false, code: 'toString' });
		expect(await post('/api/x', {}, z.string())).toEqual({ ok: false, code: 'failed' });
	});
	it('tells a stopped server apart from a cancelled request', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
		expect(await post('/api/x', {}, z.string())).toEqual({ ok: false, code: 'server-unreachable' });
		expect(await post('/api/x', {}, z.string(), AbortSignal.abort())).toEqual({
			ok: false,
			code: 'cancelled'
		});
	});
});
