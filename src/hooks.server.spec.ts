import type { RequestEvent } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { handle } from './hooks.server';

/** `Request` drops the Host and Origin headers in some runtimes, so the headers are given as is. */
async function send(path: string, headers: Record<string, string>) {
	const url = new URL(path, 'http://localhost:4173');
	const request = { url: url.href, headers: new Headers(headers) } as Request;
	const resolve = vi.fn().mockResolvedValue(new Response('reached'));
	const response = await handle({ event: { url, request } as RequestEvent, resolve });
	return { status: response.status, reached: resolve.mock.calls.length > 0 };
}

const own = { host: 'localhost:4173', 'content-type': 'application/json' };
const refused = (status: number) => ({ status, reached: false });

describe('API guard', () => {
	it.each([
		['with our origin', { ...own, origin: 'http://localhost:4173' }],
		['on 127.0.0.1', { ...own, host: '127.0.0.1:4173', origin: 'http://127.0.0.1:4173' }],
		['without an origin', { ...own, 'content-type': 'application/json; charset=utf-8' }]
	])('lets our own page through %s', async (_name, headers) => {
		expect(await send('/api/ai/analyse', headers)).toEqual({ status: 200, reached: true });
	});
	it('refuses a cross-site POST from another website', async () => {
		const headers = { ...own, origin: 'https://evil.example' };
		expect(await send('/api/ai/analyse', headers)).toEqual(refused(403));
	});
	it('refuses another app on a different local port', async () => {
		const headers = { ...own, origin: 'http://localhost:3000' };
		expect(await send('/api/ai/analyse', headers)).toEqual(refused(403));
	});
	it('refuses a sandboxed page, whose origin is "null"', async () => {
		expect(await send('/api/ai/analyse', { ...own, origin: 'null' })).toEqual(refused(403));
	});
	it('refuses a cross-site request that hides its origin', async () => {
		const headers = { ...own, 'sec-fetch-site': 'cross-site' };
		expect(await send('/api/ai/analyse', headers)).toEqual(refused(403));
	});
	it.each(['evil.example:4173', 'localhost.evil.example', '127.0.0.1.evil.example:80'])(
		'refuses a DNS-rebinding request with Host %s',
		async (host) => {
			const headers = { ...own, host, origin: `http://${host}` };
			expect(await send('/api/ai/analyse', headers)).toEqual(refused(403));
		}
	);
	it('refuses a request without a Host', async () => {
		expect(await send('/api/x', { 'content-type': 'application/json' })).toEqual(refused(403));
	});
	it.each(['text/plain', undefined])('refuses a preflight-free %s body', async (type) => {
		const headers: Record<string, string> = { host: own.host };
		if (type) headers['content-type'] = type;
		expect(await send('/api/ai/analyse', headers)).toEqual(refused(415));
	});
});

it('fills in the page language', async () => {
	const request = new Request('http://localhost:4173/');
	const event = { url: new URL(request.url), request } as RequestEvent;
	const resolve: Parameters<typeof handle>[0]['resolve'] = async (_event, options) =>
		new Response(
			await options?.transformPageChunk?.({
				html: '<html lang="%paraglide.lang%" dir="%paraglide.dir%">',
				done: true
			})
		);
	const response = await handle({ event, resolve });
	expect(await response.text()).toBe('<html lang="en" dir="ltr">');
});
