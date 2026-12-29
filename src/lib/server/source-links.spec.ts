import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { withRealLinks } from './source-links';

const redirect = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc';
const { signal } = new AbortController();
const request = vi.fn<typeof fetch>();
const linkFor = (url: string, stop = signal) => withRealLinks([{ text: 'A fact.', url }], stop);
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

it('keeps extra fields on each item when resolving links', async () => {
	leadsTo('https://ranking.example/startups');
	expect(
		await withRealLinks(
			[{ name: 'Peec AI', about: 'AI search.', url: redirect, website: 'https://peec.ai' }],
			signal
		)
	).toEqual([
		{
			name: 'Peec AI',
			about: 'AI search.',
			url: 'https://ranking.example/startups',
			website: 'https://peec.ai'
		}
	]);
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
	'leaves out an item whose redirect leads to %s',
	async (location) => {
		leadsTo(location);
		expect(await linkFor(redirect)).toEqual([]);
	}
);

it('keeps the other items, each with its own link', async () => {
	request.mockImplementation((url) =>
		Promise.resolve(
			url === `${redirect}broken`
				? new Response(null, { status: 404 })
				: new Response(null, { status: 302, headers: { location: 'https://b.example/' } })
		)
	);
	const items = [
		{ text: 'A', url: 'https://a.example/' },
		{ text: 'Broken', url: `${redirect}broken` },
		{ text: 'B', url: redirect }
	];
	expect(await withRealLinks(items, signal)).toEqual([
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
