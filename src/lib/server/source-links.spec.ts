import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { withRealLinks } from './source-links';

const redirect = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc';
const { signal } = new AbortController();
const request = vi.fn<typeof fetch>();
const linkFor = async (url: string, stop = signal) =>
	(await withRealLinks({ findings: [{ text: 'A fact.', url }] }, stop)).findings;
const leadsTo = (location?: string) =>
	request.mockResolvedValue(
		new Response(null, { status: 302, headers: location ? { location } : {} })
	);

beforeEach(() => vi.stubGlobal('fetch', request));
afterEach(() => {
	vi.unstubAllGlobals();
	request.mockReset();
});

it('replaces a redirect by the address it leads to, without going there', async () => {
	leadsTo('https://nordlicht.example/about');
	expect(await linkFor(redirect)).toEqual([
		{ text: 'A fact.', url: 'https://nordlicht.example/about' }
	]);
	expect(request).toHaveBeenCalledOnce();
	expect(request.mock.calls[0]).toMatchObject([redirect, { redirect: 'manual' }]);
});

it.each([
	'https://nordlicht.example/about',
	'http://127.0.0.1/admin',
	'http://vertexaisearch.cloud.google.com/abc',
	'https://vertexaisearch.cloud.google.com:8443/abc',
	'https://vertexaisearch.cloud.google.com.evil.example/abc',
	'https://vertexaisearch.cloud.google.com@evil.example/abc'
])('never opens %s, which the AI chose', async (url) => {
	expect(await linkFor(url)).toEqual([{ text: 'A fact.', url }]);
	expect(request).not.toHaveBeenCalled();
});

it.each([undefined, 'file:///etc/passwd', 'javascript:alert(1)', '/relative'])(
	'leaves out a finding whose redirect leads to %s',
	async (location) => {
		leadsTo(location);
		expect(await linkFor(redirect)).toEqual([]);
	}
);

it('keeps the other findings, each with its own link', async () => {
	request.mockImplementation((url) =>
		Promise.resolve(
			url === `${redirect}broken`
				? new Response(null, { status: 404 })
				: new Response(null, { status: 302, headers: { location: 'https://b.example/' } })
		)
	);
	const findings = [
		{ text: 'A', url: 'https://a.example/' },
		{ text: 'Broken', url: `${redirect}broken` },
		{ text: 'B', url: redirect }
	];
	expect((await withRealLinks({ findings }, signal)).findings).toEqual([
		{ text: 'A', url: 'https://a.example/' },
		{ text: 'B', url: 'https://b.example/' }
	]);
});

it('keeps the original link when Google does not answer', async () => {
	request.mockRejectedValue(new TypeError('fetch failed'));
	expect(await linkFor(redirect)).toEqual([{ text: 'A fact.', url: redirect }]);
});

it.each([429, 500, 503])('keeps the original link when Google answers with %i', async (status) => {
	request.mockResolvedValue(new Response(null, { status }));
	expect(await linkFor(redirect)).toEqual([{ text: 'A fact.', url: redirect }]);
});

it('passes a cancel on to the request', async () => {
	const controller = new AbortController();
	controller.abort();
	leadsTo('https://nordlicht.example/about');
	await linkFor(redirect, controller.signal);
	expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
});
