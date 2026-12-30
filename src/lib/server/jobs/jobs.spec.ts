import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { company } from '../../../../tests/samples.ts';
import type { Company, JobSearch } from '../../schemas';
import { runTask } from '../tasks';

const { signal } = new AbortController();
const request = vi.fn<typeof fetch>();
const search: JobSearch = {
	titles: ['Frontend Developer'],
	place: { name: 'Berlin', radius: 25 },
	remoteGermany: false,
	remoteEurope: false,
	hours: 'any',
	noAgencies: false
};
const remote = { ...search, place: undefined, remoteGermany: true, remoteEurope: true };
const find = (body: unknown, stop = signal) => runTask('jobs', body, stop);

const agencyRow = (change: object = {}) => ({
	referenznummer: '1001-k1.7-S',
	stellenangebotsTitel: 'Frontend Developer (m/w/d)',
	firma: 'Nordlicht Software GmbH',
	stellenlokationen: [{ adresse: { ort: 'Berlin', plz: '10115' } }],
	entfernung: 4,
	homeofficemoeglich: true,
	homeofficetyp: 'NACH_VEREINBARUNG',
	arbeitszeitVollzeit: true,
	datumErsteVeroeffentlichung: '2026-12-20',
	...change
});
const agency = (rows: object[] = [agencyRow()], change: object = {}) => ({
	maxErgebnisse: rows.length,
	...(rows.length && { ergebnisliste: rows }),
	woOutput: { bereinigterOrt: 'Berlin', suchmodus: 'UMKREISSUCHE' },
	...change
});
const himalayasRow = (change: object = {}) => ({
	guid: 'https://himalayas.app/companies/kiosk/jobs/web-engineer-22',
	applicationLink: 'https://himalayas.app/companies/kiosk/jobs/web-engineer-22?utm_source=api',
	title: 'Web Engineer &amp; more',
	companyName: 'Kiosk Labs',
	employmentType: 'Full Time',
	locationRestrictions: ['Germany'],
	description: '<p>Build <b>things</b>.</p><script>steal()</script><ul><li>React</li></ul>',
	pubDate: 1797964730,
	...change
});
const jobicyRow = (change: object = {}) => ({
	id: 33,
	url: 'https://jobicy.com/jobs/33-sap-consultant',
	jobTitle: 'SAP Consultant',
	companyName: 'Hafen Digital GmbH',
	jobTypeSlugs: ['part-time'],
	jobGeo: 'Germany,  UK',
	jobDescription: '<p>Advise clients.</p>',
	pubDate: '2026-12-15T19:36:23+00:00',
	...change
});

const ashbyRow = (change: object = {}) => ({
	id: 'ashby-job-1',
	title: 'Senior Frontend Engineer',
	location: 'Berlin, Germany',
	secondaryLocations: [],
	address: { postalAddress: { addressCountry: 'Germany' } },
	isRemote: true,
	workplaceType: 'Hybrid',
	employmentType: 'FullTime',
	publishedAt: '2026-09-15T10:00:00.000+00:00',
	isListed: true,
	jobUrl: 'https://jobs.ashbyhq.com/n8n/ashby-job-1',
	descriptionPlain: 'Build workflow automation with TypeScript.',
	...change
});

type Answer = Record<string, unknown> | ((url: URL) => Response | Promise<Response>);
type Boards = { agency?: Answer; himalayas?: Answer; jobicy?: Answer; ashby?: Answer };
/** Lets each board and company system answer in its own way. Without an answer, it finds nothing. */
function boards({
	agency: ba = agency([]),
	himalayas = { jobs: [] },
	jobicy = { jobs: [] },
	ashby = { jobs: [] }
}: Boards) {
	const answers: Record<string, Answer> = {
		'rest.arbeitsagentur.de': ba,
		'himalayas.app': himalayas,
		'jobicy.com': jobicy,
		'api.ashbyhq.com': ashby
	};
	request.mockImplementation((input) => {
		const url = input as URL;
		const answer = answers[url.hostname];
		return Promise.resolve(typeof answer === 'function' ? answer(url) : Response.json(answer));
	});
}
const asked = () => request.mock.calls.map(([url]) => url as URL);
async function found(body: unknown) {
	const reply = await find(body);
	if (!reply.ok) throw new Error(reply.code);
	return reply.data as {
		jobs: Record<string, unknown>[];
		missing: string[];
		[key: string]: unknown;
	};
}

beforeEach(() => vi.stubGlobal('fetch', request));
afterEach(() => {
	vi.unstubAllGlobals();
	request.mockReset();
});

describe('what leaves the computer', () => {
	it('is the criteria, sent only to the boards that are needed', async () => {
		boards({});
		await find({ ...search, hours: 'part', noAgencies: true });
		expect(asked().map(({ hostname }) => hostname)).toEqual(['rest.arbeitsagentur.de']);
		expect(Object.fromEntries(asked()[0].searchParams)).toEqual({
			was: 'Frontend Developer',
			wo: 'Berlin',
			umkreis: '25',
			arbeitszeit: 'tz',
			zeitarbeit: 'false',
			pav: 'false',
			veroeffentlichtseit: '28',
			size: '100',
			page: '1'
		});
		request.mockClear();
		await find({ ...remote, remoteGermany: false });
		expect(asked().map(({ hostname }) => hostname)).toEqual(['himalayas.app', 'jobicy.com']);
	});
	it.each([
		['a profile', { ...search, profile: 'React since 2022' }],
		['excluded words', { ...search, excluded: ['Secret Ltd'] }],
		['no place at all', { ...search, place: undefined }],
		['too many titles', { ...search, titles: ['a', 'b', 'c', 'd'] }],
		['an empty title', { ...search, titles: [' '] }]
	])('nothing, when the request holds %s', async (_name, body) => {
		expect(await find(body)).toEqual({ ok: false, code: 'invalid-request' });
		expect(request).not.toHaveBeenCalled();
	});
	it('keeps what was typed inside one value, and follows no redirect', async () => {
		boards({});
		await find({ ...remote, titles: ['a&wo=x#"b",c'] });
		const [ba, himalayas, jobicy] = ['rest.', 'himalayas', 'jobicy'].map((name) =>
			asked().find(({ hostname }) => hostname.startsWith(name))!
		);
		expect(ba.searchParams.get('was')).toBe('a&wo=x#"b",c');
		expect(ba.searchParams.has('wo')).toBe(false);
		expect(himalayas.searchParams.get('q')).toBe('a&wo=x#"b",c');
		expect(jobicy.searchParams.get('tag')).toBe('"a&wo=x# b  c"');
		for (const [, options] of request.mock.calls)
			expect(options).toMatchObject({ redirect: 'error', headers: { 'user-agent': 'app-ply' } });
	});
});

describe('the German board', () => {
	it('gives jobs around a place, with the place it understood', async () => {
		boards({ agency: agency() });
		expect(await found(search)).toEqual({
			jobs: [
				{
					id: 'arbeitsagentur-MTAwMS1rMS43LVM',
					source: 'arbeitsagentur',
					url: 'https://www.arbeitsagentur.de/jobsuche/jobdetail/1001-k1.7-S',
					title: 'Frontend Developer (m/w/d)',
					company: 'Nordlicht Software GmbH',
					place: 'Berlin',
					distance: 4,
					remote: 'partial',
					hours: 'full',
					published: '2026-12-20'
				}
			],
			missing: [],
			received: { arbeitsagentur: { count: 1, more: false } },
			place: 'Berlin',
			days: 28
		});
	});
	it('keeps a job whose reference holds a slash, with a link and a text', async () => {
		const reference = '1001-903891/1_74CS-S';
		boards({ agency: agency([agencyRow({ referenznummer: reference })]) });
		const [job] = (await found(search)).jobs;
		expect(job.url).toBe(
			'https://www.arbeitsagentur.de/jobsuche/jobdetail/1001-903891%252F1_74CS-S'
		);
		request.mockImplementation((input) => {
			const last = decodeURIComponent((input as URL).pathname.split('/').at(-1)!);
			expect(Buffer.from(last, 'base64').toString()).toBe(reference);
			return Promise.resolve(Response.json({ stellenangebotsBeschreibung: 'Text' }));
		});
		expect(await runTask('jobTexts', { ids: [job.id] }, signal)).toEqual({
			ok: true,
			data: [{ id: job.id, text: 'Text' }]
		});
	});
	it('says how much home office and which hours a job names', async () => {
		const rows = [
			{ homeofficeprozent: 100 },
			{ homeofficeprozent: 50 },
			{ homeofficemoeglich: false, arbeitszeitVollzeit: false },
			{
				homeofficemoeglich: undefined,
				arbeitszeitVollzeit: undefined,
				stellenlokationen: undefined
			}
		].map((change, index) =>
			agencyRow({ referenznummer: `r${index}`, stellenangebotsTitel: `Job ${index}`, ...change })
		);
		boards({ agency: agency(rows) });
		const { jobs } = await found(search);
		expect(jobs.map(({ remote, hours, place }) => [remote, hours, place])).toEqual([
			['full', 'full', 'Berlin'],
			['partial', 'full', 'Berlin'],
			['none', 'part', 'Berlin'],
			['unknown', 'unknown', '']
		]);
		const nationwide = await found({ ...remote, remoteEurope: false });
		expect(nationwide.jobs.map(({ remote }) => remote)).toEqual(['full', 'partial']);
		expect(nationwide.place).toBeUndefined();
	});
	it('names a place it does not know', async () => {
		boards({ agency: agency([], { woOutput: { suchmodus: 'UNGUELTIG' } }) });
		expect(await found(search)).toMatchObject({ jobs: [], place: null, missing: [] });
	});
	it('reads every page, and looks back less far when there is too much', async () => {
		const sizes: Record<string, number> = { 28: 900, 14: 250 };
		request.mockImplementation((input) => {
			const { searchParams } = input as URL;
			const page = searchParams.get('page');
			return Promise.resolve(
				Response.json(
					agency(
						[agencyRow({ referenznummer: `p${page}`, stellenangebotsTitel: `Page ${page}` })],
						{
							maxErgebnisse: sizes[searchParams.get('veroeffentlichtseit')!]
						}
					)
				)
			);
		});
		const reply = await found({ ...search, hours: 'full' });
		expect(reply.days).toBe(14);
		expect(reply.jobs.map(({ title }) => title)).toEqual(['Page 1', 'Page 2', 'Page 3']);
		sizes[14] = 800;
		sizes[7] = 700;
		request.mockClear();
		expect((await found(search)).days).toBe(7);
		expect(request).toHaveBeenCalledTimes(3 + 4);
	});
	it('fetches the texts of its own jobs and leaves out what cannot be loaded', async () => {
		const texts: Record<string, () => Response> = {
			'1001-A': () => Response.json({ stellenangebotsBeschreibung: ' Wir suchen dich. ' }),
			'1002-B': () => Response.json({ stellenangebotsBeschreibung: ' ' }),
			'1003-C': () => new Response('gone', { status: 404 })
		};
		request.mockImplementation((input) => {
			const last = decodeURIComponent((input as URL).pathname.split('/').at(-1)!);
			return Promise.resolve(texts[Buffer.from(last, 'base64').toString()]());
		});
		const ids = ['1001-A', '1002-B', '1003-C'].map(
			(id) => `arbeitsagentur-${Buffer.from(id).toString('base64url')}`
		);
		expect(await runTask('jobTexts', { ids: [...ids, 'jobicy-1'] }, signal)).toEqual({
			ok: true,
			data: [{ id: ids[0], text: 'Wir suchen dich.' }]
		});
		expect(request).toHaveBeenCalledTimes(3);
		const strange = await runTask('jobTexts', { ids: ['arbeitsagentur-../x'] }, signal);
		expect(strange).toEqual({ ok: false, code: 'invalid-request' });
	});
});

describe('the remote boards', () => {
	it('give jobs with a text free of markup and scripts', async () => {
		boards({ himalayas: { jobs: [himalayasRow()] }, jobicy: { jobs: [jobicyRow()] } });
		const { jobs } = await found(remote);
		expect(jobs).toEqual([
			{
				id: 'himalayas-web-engineer-22',
				source: 'himalayas',
				url: himalayasRow().applicationLink,
				title: 'Web Engineer & more',
				company: 'Kiosk Labs',
				place: 'Germany',
				remote: 'full',
				hours: 'full',
				published: '2026-12-22',
				text: 'Build things.\nReact'
			},
			expect.objectContaining({ id: 'jobicy-33', place: 'Germany, UK', hours: 'part' })
		]);
		expect(JSON.stringify(jobs)).not.toMatch(/steal|</);
	});
	it('stop reading a title, company, or description after 5,000 nested tags', async () => {
		const nested = (start: string) => `${start}${'<b>'.repeat(5001)}end`;
		boards({
			himalayas: {
				jobs: [
					himalayasRow({
						title: nested('Engineer'),
						companyName: nested('Kiosk'),
						description: nested('Build')
					})
				]
			},
			jobicy: { jobs: [jobicyRow({ jobDescription: nested('Advise') })] }
		});
		const { jobs } = await found(remote);
		expect(jobs).toEqual([
			expect.objectContaining({ title: 'Engineer', company: 'Kiosk', text: 'Build' }),
			expect.objectContaining({ text: 'Advise' })
		]);
	});
	it('tell jobs in Germany from jobs in Europe, and filter the hours', async () => {
		const everywhere = {
			guid: 'x/job-2',
			locationRestrictions: undefined,
			employmentType: null,
			title: 'Anywhere'
		};
		const many = {
			guid: 'x/job-3',
			locationRestrictions: ['Austria', 'France', 'Germany', 'Spain'],
			title: 'Many'
		};
		boards({
			himalayas: { jobs: [himalayasRow(), himalayasRow(everywhere), himalayasRow(many)] },
			jobicy: {
				jobs: [jobicyRow(), jobicyRow({ id: 34, jobGeo: undefined, jobTypeSlugs: undefined })]
			}
		});
		const titles = async (change: object) =>
			(await found({ ...remote, ...change })).jobs.map(({ title, place }) => [title, place]);
		expect(await titles({ remoteEurope: false })).toEqual([['Web Engineer & more', 'Germany']]);
		expect(await titles({ remoteGermany: false })).toEqual([
			['Anywhere', ''],
			['Many', 'Austria, France, Germany, …'],
			['SAP Consultant', 'Germany, UK'],
			['SAP Consultant', '']
		]);
		expect(await titles({ remoteGermany: false, hours: 'full' })).toEqual([
			['Anywhere', ''],
			['Many', 'Austria, France, Germany, …'],
			['SAP Consultant', '']
		]);
	});
	it('are read page by page, for each title', async () => {
		const full = Array.from({ length: 20 }, (_, index) => himalayasRow({ guid: `x/job-${index}` }));
		const pages: Record<string, object[]> = { 1: full, 2: [himalayasRow()] };
		request.mockImplementation((input) => {
			const { hostname, searchParams } = input as URL;
			const jobs = hostname === 'himalayas.app' ? pages[searchParams.get('page')!] : [];
			return Promise.resolve(Response.json({ jobs }));
		});
		await found({ ...remote, remoteGermany: false, titles: ['One', 'Two'] });
		const pagesAsked = asked().filter(({ hostname }) => hostname === 'himalayas.app');
		expect(pagesAsked.map(({ searchParams }) => searchParams.get('page'))).toEqual([
			'1',
			'2',
			'1',
			'2'
		]);
	});
	it.each([
		'javascript:alert(1)',
		'http://himalayas.app/x',
		'https://himalayas.app.evil.example/x',
		'https://himalayas.app@evil.example/x',
		'not a link'
	])('cannot place the link %s', async (applicationLink) => {
		boards({
			himalayas: { jobs: [himalayasRow({ applicationLink }), himalayasRow({ title: 'Safe' })] },
			jobicy: { jobs: [jobicyRow({ url: applicationLink }), jobicyRow()] }
		});
		const { jobs } = await found(remote);
		expect(jobs.map(({ title }) => title)).toEqual(['Safe', 'SAP Consultant']);
	});
	it('cannot use an id that means something in an address', async () => {
		const rows = [jobicyRow({ id: '../../settings', jobTitle: 'Bad' }), jobicyRow()];
		boards({ jobicy: { jobs: rows } });
		expect((await found(remote)).jobs).toHaveLength(1);
	});
});

describe('what each board sent', () => {
	const received = async (body: unknown) => (await found(body)).received;
	const many = <Row>(count: number, row: (index: number) => Row) =>
		Array.from({ length: count }, (_, index) => row(index));

	it('counts a job once, however many titles and places find it', async () => {
		boards({
			agency: agency([agencyRow(), agencyRow({ referenznummer: 'other' })]),
			himalayas: { jobs: [himalayasRow(), himalayasRow({ guid: 'x/other' })] },
			jobicy: { jobs: [jobicyRow(), jobicyRow(), jobicyRow({ id: 34 })] }
		});
		const body = { ...search, titles: ['One', 'Two'], remoteGermany: true };
		expect(await received(body)).toEqual({
			arbeitsagentur: { count: 2, more: false },
			himalayas: { count: 2, more: false },
			jobicy: { count: 2, more: false }
		});
	});
	it('counts the jobs that are then left out for their hours, country, or lack of home office', async () => {
		boards({
			agency: agency([agencyRow({ homeofficemoeglich: false })]),
			himalayas: { jobs: [himalayasRow({ employmentType: 'Part Time' })] },
			jobicy: { jobs: [jobicyRow()] }
		});
		const reply = await found({ ...remote, remoteEurope: false, hours: 'full' });
		expect(reply.jobs).toEqual([]);
		expect(reply.received).toEqual({
			arbeitsagentur: { count: 1, more: false },
			himalayas: { count: 1, more: false },
			jobicy: { count: 1, more: false }
		});
	});
	it.each([
		[500, false],
		[501, true]
	])('says whether the German board has more: %i found', async (maxErgebnisse, more) => {
		boards({ agency: agency([agencyRow()], { maxErgebnisse }) });
		expect(await received(search)).toEqual({ arbeitsagentur: { count: 1, more } });
	});
	it.each([
		[19, false],
		[20, true]
	])('says whether Himalayas has more: %i on the last page', async (last, more) => {
		boards({
			himalayas: ({ searchParams }) => {
				const page = searchParams.get('page');
				const size = page === '3' ? last : 20;
				return Response.json({
					jobs: many(size, (index) => himalayasRow({ guid: `x/job-${page}-${index}` }))
				});
			}
		});
		expect(await received({ ...remote, remoteGermany: false })).toMatchObject({
			himalayas: { count: 40 + last, more }
		});
	});
	it.each([
		[99, false],
		[100, true]
	])('says whether Jobicy has more: %i sent', async (count, more) => {
		boards({ jobicy: { jobs: many(count, (id) => jobicyRow({ id })) } });
		expect(await received(remote)).toMatchObject({ jobicy: { count, more } });
	});
});

describe('a board that fails', () => {
	const broken: [string, Answer][] = [
		['is busy', () => new Response('slow down', { status: 429 })],
		['has an error', () => new Response(null, { status: 500 })],
		['sends no JSON', () => new Response('<html>')],
		['sends nothing', () => new Response(null)],
		['changes its format', { jobs: [{ name: 'x' }], maxErgebnisse: 1, ergebnisliste: [{ x: 1 }] }],
		['renames its list', { results: [], maxErgebnisse: 4 }],
		['redirects or cannot be reached', () => Promise.reject(new TypeError('fetch failed'))],
		['sends too much', () => new Response(new Uint8Array(10_000_001))]
	];
	it.each(broken)('is named when it %s, and the others still count', async (_name, answer) => {
		const good = {
			agency: agency(),
			himalayas: { jobs: [himalayasRow()] },
			jobicy: { jobs: [jobicyRow()] }
		};
		const names = { agency: 'arbeitsagentur', himalayas: 'himalayas', jobicy: 'jobicy' };
		for (const board of ['agency', 'himalayas', 'jobicy'] as const) {
			boards({ ...good, [board]: answer });
			const { jobs, missing, received } = await found(remote);
			expect(missing, board).toEqual([names[board]]);
			expect(received, board).not.toHaveProperty(names[board]);
			expect(Object.keys(received as object), board).toHaveLength(2);
			expect(jobs, board).toHaveLength(2);
		}
	});
	/** Three pages at the German board, each with one job. */
	const threePages = (input: unknown) => {
		const page = (input as URL).searchParams.get('page');
		const row = agencyRow({ referenznummer: `p${page}`, stellenangebotsTitel: `Page ${page}` });
		return Response.json(agency([row], { maxErgebnisse: 250 }));
	};
	const isPage = (input: unknown, page: string) => (input as URL).searchParams.get('page') === page;

	it('is named, and keeps the pages that did arrive', async () => {
		request.mockImplementation((input) =>
			Promise.resolve(isPage(input, '3') ? new Response(null, { status: 500 }) : threePages(input))
		);
		const { jobs, missing, place, received } = await found(search);
		expect(jobs.map(({ title }) => title)).toEqual(['Page 1', 'Page 2']);
		expect(received).toEqual({ arbeitsagentur: { count: 2, more: false } });
		expect([missing, place]).toEqual([['arbeitsagentur'], 'Berlin']);
	});
	it('is named, and keeps the searches that worked', async () => {
		request.mockImplementation((input) =>
			(input as URL).searchParams.get('was') === 'One'
				? Promise.reject(new TypeError('fetch failed'))
				: Promise.resolve(threePages(input))
		);
		const { jobs, missing, place } = await found({ ...search, titles: ['One', 'Two'] });
		expect(jobs).toHaveLength(3);
		expect([missing, place]).toEqual([['arbeitsagentur'], 'Berlin']);
	});
	it('is named, and keeps the remote jobs of the pages before', async () => {
		const full = Array.from({ length: 20 }, (_, index) =>
			himalayasRow({ guid: `x/job-${index}`, title: `Job ${index}` })
		);
		request.mockImplementation((input) => {
			if ((input as URL).hostname !== 'himalayas.app')
				return Promise.resolve(Response.json({ jobs: [] }));
			return isPage(input, '1')
				? Promise.resolve(Response.json({ jobs: full }))
				: Promise.reject(new TypeError('fetch failed'));
		});
		const { jobs, missing } = await found({ ...remote, remoteGermany: true, place: undefined });
		expect(jobs).toHaveLength(20);
		expect(missing).toContain('himalayas');
	});
	it('keeps what arrived before the time for the whole search was up', async () => {
		const whole = new AbortController();
		const timeout = vi
			.spyOn(AbortSignal, 'timeout')
			.mockImplementation((ms) => (ms === 40_000 ? whole.signal : new AbortController().signal));
		request.mockImplementation((input, options) => {
			if (isPage(input, '1')) return Promise.resolve(threePages(input));
			whole.abort();
			return Promise.reject(options?.signal?.reason as Error);
		});
		const { jobs, missing } = await found(search);
		expect(jobs.map(({ title }) => title)).toEqual(['Page 1']);
		expect(missing).toEqual(['arbeitsagentur']);
		timeout.mockRestore();
	});
	it('ends the search only when all of them fail', async () => {
		request.mockRejectedValue(new TypeError('fetch failed'));
		expect(await find(remote)).toEqual({ ok: false, code: 'jobs-unreachable' });
	});
	it('does not turn a cancelled search into a failed one', async () => {
		const stop = new AbortController();
		request.mockImplementation((_url, options) => {
			stop.abort();
			return Promise.reject(options?.signal?.reason as Error);
		});
		expect(await find(remote, stop.signal)).toEqual({ ok: false, code: 'cancelled' });
	});
});

describe('followed companies on Ashby', () => {
	const deepl: Company = { system: 'ashby', slug: 'DeepL', name: 'DeepL' };
	const withCompanies = (companies: Company[] = [company], change: object = {}) => ({
		...search,
		...change,
		companies
	});

	it('previews open listed jobs up to five titles, and copes with an empty list', async () => {
		const rows = Array.from({ length: 7 }, (_, index) =>
			ashbyRow({ id: `j-${index}`, title: `Role ${index}` })
		);
		boards({ ashby: { jobs: [...rows, ashbyRow({ id: 'hidden', isListed: false })] } });
		expect(await runTask('company', { system: 'ashby', slug: 'n8n' }, signal)).toEqual({
			ok: true,
			data: { open: 7, titles: ['Role 0', 'Role 1', 'Role 2', 'Role 3', 'Role 4'] }
		});
		expect(asked().map((url) => url.href)).toEqual([
			'https://api.ashbyhq.com/posting-api/job-board/n8n'
		]);

		boards({ ashby: { jobs: [] } });
		expect(await runTask('company', { system: 'ashby', slug: 'langfuse' }, signal)).toEqual({
			ok: true,
			data: { open: 0, titles: [] }
		});
	});

	it('reports a failed or cancelled preview', async () => {
		boards({ ashby: () => new Response('missing', { status: 404 }) });
		expect(await runTask('company', { system: 'ashby', slug: 'gone' }, signal)).toEqual({
			ok: false,
			code: 'company-unreachable'
		});
		const stop = new AbortController();
		request.mockImplementation((_url, options) => {
			stop.abort();
			return Promise.reject(options?.signal?.reason as Error);
		});
		expect(await runTask('company', { system: 'ashby', slug: 'n8n' }, stop.signal)).toEqual({
			ok: false,
			code: 'cancelled'
		});
	});

	it('asks only the company address with no criteria, and sends boards no companies', async () => {
		boards({ ashby: { jobs: [ashbyRow()] } });
		const reply = await found(withCompanies());
		const ashbyUrl = asked().find(({ hostname }) => hostname === 'api.ashbyhq.com')!;
		expect(ashbyUrl.href).toBe('https://api.ashbyhq.com/posting-api/job-board/n8n');
		expect(ashbyUrl.search).toBe('');
		const boardUrl = asked().find(({ hostname }) => hostname === 'rest.arbeitsagentur.de')!;
		expect(boardUrl.href).not.toContain('n8n');
		expect(reply).toEqual({
			jobs: [
				{
					id: 'ashby-ashby-job-1',
					source: 'ashby',
					url: 'https://jobs.ashbyhq.com/n8n/ashby-job-1',
					title: 'Senior Frontend Engineer',
					company: 'n8n',
					place: 'Berlin, Germany',
					remote: 'partial',
					hours: 'full',
					published: '2026-09-15',
					text: 'Build workflow automation with TypeScript.'
				}
			],
			missing: [],
			received: { arbeitsagentur: { count: 0, more: false } },
			followed: { missing: [], received: 1 },
			place: 'Berlin',
			days: 28
		});
	});

	it('maps workplaceType without trusting isRemote, and maps employmentType', async () => {
		boards({
			ashby: {
				jobs: [
					ashbyRow({
						id: 'r1',
						title: 'Frontend Developer 1',
						isRemote: false,
						workplaceType: 'Remote',
						employmentType: 'FullTime'
					}),
					ashbyRow({
						id: 'r2',
						title: 'Frontend Developer 2',
						isRemote: true,
						workplaceType: 'Hybrid',
						employmentType: 'PartTime'
					}),
					ashbyRow({
						id: 'r3',
						title: 'Frontend Developer 3',
						isRemote: true,
						workplaceType: 'OnSite',
						employmentType: 'Contract'
					}),
					ashbyRow({
						id: 'r4',
						title: 'Frontend Developer 4',
						isRemote: true,
						workplaceType: null,
						employmentType: undefined
					})
				]
			}
		});
		const { jobs } = await found(withCompanies());
		expect(jobs.map(({ remote, hours }) => [remote, hours])).toEqual([
			['full', 'full'],
			['partial', 'part'],
			['none', 'unknown'],
			['unknown', 'unknown']
		]);

		const fullOnly = await found(withCompanies([company], { hours: 'full' }));
		expect(fullOnly.jobs.map(({ id }) => id)).toEqual(['ashby-r1', 'ashby-r3', 'ashby-r4']);
		expect(fullOnly.followed).toEqual({ missing: [], received: 4 });
	});

	it('applies the place rule, orders local places first, and counts received jobs without unlisted ones', async () => {
		const country = (addressCountry?: string) =>
			addressCountry === undefined ? undefined : { postalAddress: { addressCountry } };
		boards({
			ashby: {
				jobs: [
					ashbyRow({
						id: 'eu',
						title: 'Frontend Engineer EU',
						location: 'Remote - EU',
						address: country('European Union')
					}),
					ashbyRow({
						id: 'no-country',
						title: 'Frontend Engineer Anywhere',
						location: 'Remote',
						address: undefined
					}),
					ashbyRow({
						id: 'mixed',
						title: 'Frontend Engineer Multi',
						location: 'Massachusetts, United States',
						address: country('USA'),
						secondaryLocations: [
							{ location: 'Berlin, Germany', address: country('Deutschland') },
							{ location: 'Munich, Germany', address: country('DE') },
							{ location: 'Europe', address: country('Europe') },
							{ location: 'London, UK', address: country('United Kingdom') }
						]
					}),
					ashbyRow({
						id: 'us-only',
						title: 'Frontend Engineer US',
						location: 'San Francisco, United States',
						address: country('United States')
					}),
					ashbyRow({
						id: 'other-title',
						title: 'Product Designer',
						location: 'Berlin, Germany',
						address: country('Germany')
					}),
					ashbyRow({
						id: 'unlisted',
						title: 'Frontend Engineer Hidden',
						isListed: false
					})
				]
			}
		});
		const reply = await found(withCompanies());
		expect(reply.jobs.map(({ id, place }) => [id, place])).toEqual([
			['ashby-eu', 'Remote - EU'],
			['ashby-no-country', 'Remote'],
			['ashby-mixed', 'Berlin, Germany; Munich, Germany; Europe; …']
		]);
		expect(reply.followed).toEqual({ missing: [], received: 5 });
	});

	it('treats an empty list or one with only unlisted jobs as a valid answer', async () => {
		boards({ ashby: { jobs: [] } });
		expect((await found(withCompanies())).followed).toEqual({ missing: [], received: 0 });
		boards({ ashby: { jobs: [ashbyRow({ isListed: false })] } });
		expect((await found(withCompanies())).followed).toEqual({ missing: [], received: 0 });
	});

	it('drops a posting linking to another host, and flags format changed when none stays', async () => {
		boards({
			ashby: {
				jobs: [
					ashbyRow({ id: 'bad', jobUrl: 'https://evil.example/n8n/bad' }),
					ashbyRow({ id: 'good' })
				]
			}
		});
		expect((await found(withCompanies())).jobs.map(({ id }) => id)).toEqual(['ashby-good']);

		boards({
			ashby: {
				jobs: [ashbyRow({ id: 'bad', jobUrl: 'https://evil.example/n8n/bad' })]
			}
		});
		const reply = await found(withCompanies());
		expect(reply.jobs).toEqual([]);
		expect(reply.followed).toEqual({ missing: ['n8n'], received: 0 });
	});

	const broken: [string, Answer][] = [
		['is busy', () => new Response('slow down', { status: 429 })],
		['has an error', () => new Response(null, { status: 500 })],
		['sends no JSON', () => new Response('<html>')],
		['sends nothing', () => new Response(null)],
		['changes its format', { jobs: [{ name: 'x' }] }],
		['renames its list', { results: [] }],
		['redirects or cannot be reached', () => Promise.reject(new TypeError('fetch failed'))],
		['sends too much', () => new Response(new Uint8Array(10_000_001))]
	];
	it.each(broken)('names only the company that %s, and keeps the other', async (_name, answer) => {
		boards({
			ashby: (url) => {
				if (url.pathname.endsWith('/DeepL'))
					return typeof answer === 'function' ? answer(url) : Response.json(answer);
				return Response.json({ jobs: [ashbyRow()] });
			}
		});
		const reply = await found(withCompanies([company, deepl]));
		expect(reply.jobs.map(({ id }) => id)).toEqual(['ashby-ashby-job-1']);
		expect(reply.followed).toEqual({ missing: ['DeepL'], received: 1 });
	});

	it('keeps company jobs when all boards fail, and fails only when everything fails', async () => {
		boards({
			agency: () => Promise.reject(new TypeError('fetch failed')),
			ashby: { jobs: [ashbyRow()] }
		});
		const reply = await found(withCompanies());
		expect(reply.jobs).toHaveLength(1);
		expect(reply.missing).toEqual(['arbeitsagentur']);
		expect(reply.followed).toEqual({ missing: [], received: 1 });

		boards({
			agency: () => Promise.reject(new TypeError('fetch failed')),
			ashby: () => Promise.reject(new TypeError('fetch failed'))
		});
		expect(await find(withCompanies())).toEqual({ ok: false, code: 'jobs-unreachable' });
	});

	it('keeps only the company posting when boards list the job too, also under a place past the third', async () => {
		const germany = { postalAddress: { addressCountry: 'Germany' } };
		boards({
			agency: agency([
				agencyRow({
					stellenangebotsTitel: 'Senior Frontend Engineer (m/w/d)',
					firma: 'n8n GmbH',
					stellenlokationen: [{ adresse: { ort: 'München' } }],
					datumErsteVeroeffentlichung: '2026-12-20'
				})
			]),
			himalayas: {
				jobs: [
					himalayasRow({
						title: 'Senior Frontend Engineer',
						companyName: 'n8n',
						locationRestrictions: ['Germany']
					})
				]
			},
			ashby: {
				jobs: [
					ashbyRow({
						secondaryLocations: ['Hamburg', 'Leipzig', 'Munich'].map((location) => ({
							location,
							address: germany
						}))
					})
				]
			}
		});
		const reply = await found(withCompanies([company], { remoteGermany: true }));
		expect(reply.missing).toEqual([]);
		expect(reply.jobs.map(({ source, place }) => [source, place])).toEqual([
			['ashby', 'Berlin, Germany; Hamburg; Leipzig; …']
		]);
	});

	it('reads more than four companies in turns, and cancels cleanly', async () => {
		const five = Array.from({ length: 5 }, (_, index) => ({
			system: 'ashby' as const,
			slug: `co-${index}`,
			name: `Co ${index}`
		}));
		boards({
			ashby: (url) => {
				const slug = url.pathname.split('/').at(-1)!;
				return Response.json({
					jobs: [ashbyRow({ id: `${slug}-1`, jobUrl: `https://jobs.ashbyhq.com/${slug}/1` })]
				});
			}
		});
		const reply = await found(withCompanies(five));
		expect(reply.jobs).toHaveLength(5);
		expect(reply.followed).toEqual({ missing: [], received: 5 });

		const stop = new AbortController();
		request.mockImplementation((_url, options) => {
			stop.abort();
			return Promise.reject(options?.signal?.reason as Error);
		});
		expect(await find(withCompanies([company]), stop.signal)).toEqual({
			ok: false,
			code: 'cancelled'
		});
	});
});
