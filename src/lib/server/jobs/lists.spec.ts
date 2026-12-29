import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StartupsReply } from '../../schemas';
import { findLists } from './lists';

type RawStartup = StartupsReply['startups'][number];

const { signal } = new AbortController();
const request = vi.fn<typeof fetch>();
const hrefOf = (input: Parameters<typeof fetch>[0]) => (input as URL).href;
const asked = () => request.mock.calls.map(([url]) => hrefOf(url));

const startup = (name: string, website = '', extra: Partial<RawStartup> = {}): RawStartup => ({
	name,
	about: `${name} builds software.`,
	url: 'https://ranking.example/startups',
	website,
	...extra
});

const ashbyReply = (titles: string[]) =>
	Response.json({
		jobs: titles.map((title, index) => ({
			id: `a-${index}`,
			title,
			location: 'Berlin',
			publishedAt: '2026-12-20T09:00:00Z',
			jobUrl: `https://jobs.ashbyhq.com/co/a-${index}`
		}))
	});

const greenhouseReply = (titles: string[]) =>
	Response.json({
		jobs: titles.map((title, index) => ({
			id: index + 1,
			title,
			absolute_url: `https://co.example/jobs/${index + 1}`,
			first_published: '2026-12-20T09:00:00Z'
		}))
	});

const notFound = () => new Response(null, { status: 404 });

beforeEach(() => {
	vi.stubGlobal('fetch', request);
	request.mockResolvedValue(notFound());
});
afterEach(() => {
	vi.unstubAllGlobals();
	request.mockReset();
});

describe('finding job lists for suggested startups', () => {
	it('asks the exact addresses for joined, dashed, umlaut, and website names, and none for signs only', async () => {
		const reply = await findLists(
			[
				startup('Black Forest Labs'),
				startup('Peec AI', 'https://www.peec.ai/about'),
				startup('Müller & Söhne GmbH'),
				startup('!!!', 'https://ignored.example')
			],
			signal
		);
		expect(reply).toEqual({
			ok: true,
			data: {
				startups: [
					{
						name: 'Black Forest Labs',
						about: 'Black Forest Labs builds software.',
						url: 'https://ranking.example/startups'
					},
					{
						name: 'Peec AI',
						about: 'Peec AI builds software.',
						url: 'https://ranking.example/startups',
						website: 'https://www.peec.ai/about'
					},
					{
						name: 'Müller & Söhne GmbH',
						about: 'Müller & Söhne GmbH builds software.',
						url: 'https://ranking.example/startups'
					},
					{
						name: '!!!',
						about: '!!! builds software.',
						url: 'https://ranking.example/startups',
						website: 'https://ignored.example'
					}
				],
				complete: true
			}
		});
		const slugs = [
			'blackforestlabs',
			'black-forest-labs',
			'peecai',
			'peec-ai',
			'peec',
			'muellersoehne',
			'mueller-soehne'
		];
		const expected = [
			...slugs.map((slug) => `https://api.ashbyhq.com/posting-api/job-board/${slug}`),
			...slugs.map((slug) => `https://${slug}.jobs.personio.de/xml?language=de`),
			...slugs.map((slug) => `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`),
			...slugs.map((slug) => `https://${slug}.recruitee.com/api/offers/`)
		];
		expect(new Set(asked())).toEqual(new Set(expected));
		expect(asked()).toHaveLength(expected.length);
	});

	it('asks no system for signs-only names or an empty list', async () => {
		expect(await findLists([], signal)).toEqual({
			ok: true,
			data: { startups: [], complete: true }
		});
		expect(await findLists([startup('!!!')], signal)).toEqual({
			ok: true,
			data: {
				startups: [
					{
						name: '!!!',
						about: '!!! builds software.',
						url: 'https://ranking.example/startups'
					}
				],
				complete: true
			}
		});
		expect(request).not.toHaveBeenCalled();
	});

	it.each([
		['unrelated site', 'Peec', 'https://linkedin.com/company/peec', ['peec']],
		['short host label', 'X Co Labs', 'https://x.co.uk', ['xcolabs', 'x-co-labs']],
		['IPv4 address', '127 Labs', 'http://127.0.0.1', ['127labs', '127-labs']],
		['IPv6 address', '2001 Labs', 'http://[2001:db8::1]', ['2001labs', '2001-labs']],
		['single-label host', 'Localhost', 'http://localhost', ['localhost']],
		['host containing invalid slug characters', 'Peec', 'https://peec_ai.example', ['peec']]
	])('%s as website adds no extra name', async (_label, name, website, expectedSlugs) => {
		await findLists([startup(name, website)], signal);
		const expected = [
			...expectedSlugs.map((slug) => `https://api.ashbyhq.com/posting-api/job-board/${slug}`),
			...expectedSlugs.map((slug) => `https://${slug}.jobs.personio.de/xml?language=de`),
			...expectedSlugs.map((slug) => `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`),
			...expectedSlugs.map((slug) => `https://${slug}.recruitee.com/api/offers/`)
		];
		expect(new Set(asked())).toEqual(new Set(expected));
		expect(asked()).toHaveLength(expected.length);
	});

	it('rebuilds a hostile company name so dots, slashes, and @ never reach a host name', async () => {
		await findLists([startup('a.b/c@d')], signal);
		const urls = asked();
		expect(urls).toHaveLength(8);
		for (const url of urls) {
			const parsed = new URL(url);
			expect(parsed.username).toBe('');
			expect(parsed.href).toMatch(/abcd|ab-c-d/);
		}
	});

	it('prefers the startup name over its website when both have jobs (Terra One)', async () => {
		request.mockImplementation((input) => {
			const url = hrefOf(input);
			if (url.endsWith('/job-board/terra-one')) return Promise.resolve(ashbyReply(['Grid Ops']));
			if (url.endsWith('/job-board/terra')) {
				return Promise.resolve(ashbyReply(['Translator 1', 'Translator 2', 'Translator 3']));
			}
			return Promise.resolve(notFound());
		});
		const reply = await findLists([startup('Terra One', 'https://terra.one')], signal);
		expect(reply.ok && reply.data.startups[0].list).toEqual({
			system: 'ashby',
			slug: 'terra-one',
			open: 1,
			titles: ['Grid Ops']
		});
	});

	it('prefers a list with jobs over an empty one under the own name (Peec AI)', async () => {
		request.mockImplementation((input) => {
			const url = hrefOf(input);
			if (url.endsWith('/job-board/peec-ai')) return Promise.resolve(ashbyReply([]));
			if (url.endsWith('/job-board/peec')) return Promise.resolve(ashbyReply(['Engineer', 'PM']));
			return Promise.resolve(notFound());
		});
		const reply = await findLists([startup('Peec AI', 'https://peec.ai')], signal);
		expect(reply.ok && reply.data.startups[0].list).toEqual({
			system: 'ashby',
			slug: 'peec',
			open: 2,
			titles: ['Engineer', 'PM']
		});
	});

	it('prefers a list with jobs regardless of lookup order, and prefers more jobs on ties', async () => {
		request.mockImplementation((input) => {
			const url = hrefOf(input);
			if (url.endsWith('/job-board/peec')) return Promise.resolve(ashbyReply(['Engineer']));
			if (url.endsWith('/boards/peec-ai/jobs')) return Promise.resolve(greenhouseReply([]));
			if (url.endsWith('/job-board/acme')) return Promise.resolve(ashbyReply(['Role A']));
			if (url.endsWith('/boards/acme/jobs')) {
				return Promise.resolve(greenhouseReply(['Role A', 'Role B', 'Role C']));
			}
			return Promise.resolve(notFound());
		});
		const reply = await findLists(
			[startup('Peec AI', 'https://peec.ai'), startup('Acme', 'https://acme.example')],
			signal
		);
		expect(reply.ok && reply.data.startups.map(({ list }) => list)).toEqual([
			{ system: 'ashby', slug: 'peec', open: 1, titles: ['Engineer'] },
			{ system: 'greenhouse', slug: 'acme', open: 3, titles: ['Role A', 'Role B', 'Role C'] }
		]);
	});

	it('picks one list when two systems carry the same count (Helsing)', async () => {
		const roles = ['Software Engineer', 'Systems Engineer'];
		request.mockImplementation((input) => {
			const url = hrefOf(input);
			if (url.endsWith('/job-board/helsing')) return Promise.resolve(ashbyReply(roles));
			if (url.endsWith('/boards/helsing/jobs')) return Promise.resolve(greenhouseReply(roles));
			return Promise.resolve(notFound());
		});
		const reply = await findLists([startup('Helsing', 'https://helsing.ai')], signal);
		expect(reply.ok && reply.data.startups).toHaveLength(1);
		expect(reply.ok && reply.data.startups[0].list).toEqual({
			system: 'ashby',
			slug: 'helsing',
			open: 2,
			titles: roles
		});
	});

	it('marks complete false on 429 or a changed format while keeping other lists', async () => {
		request.mockImplementation((input) => {
			const url = hrefOf(input);
			if (url.endsWith('/job-board/peec')) return Promise.resolve(ashbyReply(['Engineer']));
			if (url.includes('personio.de')) return Promise.resolve(new Response(null, { status: 429 }));
			if (url.includes('recruitee.com')) return Promise.resolve(Response.json({ changed: true }));
			return Promise.resolve(notFound());
		});
		const reply = await findLists([startup('Peec AI', 'https://peec.ai')], signal);
		expect(reply).toEqual({
			ok: true,
			data: {
				startups: [
					{
						name: 'Peec AI',
						about: 'Peec AI builds software.',
						url: 'https://ranking.example/startups',
						website: 'https://peec.ai',
						list: { system: 'ashby', slug: 'peec', open: 1, titles: ['Engineer'] }
					}
				],
				complete: false
			}
		});
	});

	it('marks complete false when the 40-second time limit expires and keeps earlier lists', async () => {
		const whole = new AbortController();
		const timeout = vi
			.spyOn(AbortSignal, 'timeout')
			.mockImplementation((ms) => (ms === 40_000 ? whole.signal : new AbortController().signal));
		request.mockImplementation((input, options) => {
			const url = hrefOf(input);
			if (url.endsWith('/job-board/helsing')) return Promise.resolve(ashbyReply(['Engineer']));
			if (url.includes('greenhouse.io')) {
				whole.abort();
				return Promise.reject(options?.signal?.reason as Error);
			}
			return Promise.resolve(notFound());
		});
		const reply = await findLists([startup('Helsing')], signal);
		timeout.mockRestore();
		expect(reply.ok && reply.data.complete).toBe(false);
		expect(reply.ok && reply.data.startups[0].list).toEqual({
			system: 'ashby',
			slug: 'helsing',
			open: 1,
			titles: ['Engineer']
		});
	});

	it('merges duplicate companies and drops invalid or Google-redirect websites', async () => {
		const redirect = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc';
		const reply = await findLists(
			[
				startup('Nordlicht', 'javascript:alert(1)'),
				startup('Nordlicht GmbH', 'https://nordlicht.example'),
				startup('VARM', redirect)
			],
			signal
		);
		expect(reply).toEqual({
			ok: true,
			data: {
				startups: [
					{
						name: 'Nordlicht',
						about: 'Nordlicht builds software.',
						url: 'https://ranking.example/startups'
					},
					{
						name: 'VARM',
						about: 'VARM builds software.',
						url: 'https://ranking.example/startups'
					}
				],
				complete: true
			}
		});
	});

	it.each([
		[
			'the one it is named after, also when listed later',
			[startup('Terra One', 'https://terra.one'), startup('Terra')],
			'terra',
			[undefined, 'terra']
		],
		[
			'the first of two with the same website',
			[startup('Peec AI', 'https://peec.ai'), startup('Peec Labs', 'https://peec.ai')],
			'peec',
			['peec', undefined]
		],
		[
			'the first of two spellings of one name',
			[startup('Müller'), startup('Mueller')],
			'mueller',
			['mueller', undefined]
		]
	])('gives a list that fits two startups to %s', async (_label, startups, slug, expected) => {
		request.mockImplementation((input) => {
			const found = hrefOf(input).endsWith(`/job-board/${slug}`);
			return Promise.resolve(found ? ashbyReply(['Engineer']) : notFound());
		});
		const reply = await findLists(startups, signal);
		expect(reply.ok && reply.data.startups.map(({ list }) => list?.slug)).toEqual(expected);
	});

	it('spells letters without an accent in plain ones, as in file names', async () => {
		await findLists([startup('Ørsted Łódź Café')], signal);
		const slugs = asked()
			.filter((url) => url.includes('ashbyhq.com'))
			.map((url) => url.split('/').at(-1));
		expect(slugs).toEqual(['orstedlodzcafe', 'orsted-lodz-cafe']);
	});

	it('returns cancelled when the caller aborts', async () => {
		const stop = new AbortController();
		request.mockImplementation((_url, options) => {
			stop.abort();
			return Promise.reject(options?.signal?.reason as Error);
		});
		expect(await findLists([startup('Helsing')], stop.signal)).toEqual({
			ok: false,
			code: 'cancelled'
		});
	});
});
