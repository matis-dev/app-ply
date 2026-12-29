import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { company } from '../../../../tests/samples.ts';
import type { Company, JobSearch } from '../../schemas';
import { runTask } from '../tasks';

const { signal } = new AbortController();
const request = vi.fn<typeof fetch>();
const search: JobSearch = {
	titles: ['Software Engineer'],
	place: { name: 'Berlin', radius: 25 },
	remoteGermany: false,
	remoteEurope: false,
	hours: 'any',
	noAgencies: false
};
const find = (companies: Company[], change: object = {}, stop = signal) =>
	runTask('jobs', { ...search, ...change, companies }, stop);
const asked = () => request.mock.calls.map(([url]) => url as URL);

async function found(companies: Company[], change: object = {}) {
	const reply = await find(companies, change);
	if (!reply.ok) throw new Error(reply.code);
	return reply.data as {
		jobs: Record<string, unknown>[];
		missing: string[];
		followed: { missing: string[]; received: number };
	};
}

const personioCo: Company = { system: 'personio', slug: 'Personio', name: 'Personio' };
const otherPersonio: Company = { system: 'personio', slug: 'celonis', name: 'Celonis' };
const greenhouseCo: Company = { system: 'greenhouse', slug: 'N26', name: 'N26' };
const otherGreenhouse: Company = { system: 'greenhouse', slug: 'sumup', name: 'SumUp' };
const recruiteeCo: Company = { system: 'recruitee', slug: 'Bunq', name: 'bunq' };
const otherRecruitee: Company = { system: 'recruitee', slug: 'mollie', name: 'Mollie' };

type PersonioInput = {
	id?: string;
	name?: string;
	office?: string;
	additionalOffices?: string[];
	schedule?: string;
	createdAt?: string;
	descriptions?: { name: string; value: string }[];
	omitDescriptions?: boolean;
};

const personioPosition = ({
	id = '101',
	name = 'Senior Software Engineer',
	office = 'Munich Office',
	additionalOffices = [],
	schedule = 'full-time',
	createdAt = '2026-12-20T09:00:00+00:00',
	descriptions = [{ name: 'About', value: '<p>Build HR software.</p>' }],
	omitDescriptions = false
}: PersonioInput = {}) => {
	const extra = additionalOffices.length
		? `<additionalOffices>${additionalOffices.map((one) => `<office>${one}</office>`).join('')}</additionalOffices>`
		: '';
	const parts = omitDescriptions
		? ''
		: `<jobDescriptions>${descriptions
				.map(
					(part) =>
						`<jobDescription><name>${part.name}</name><value><![CDATA[${part.value}]]></value></jobDescription>`
				)
				.join('')}</jobDescriptions>`;
	return `<position>
		<id>${id}</id>
		<name>${name}</name>
		${office ? `<office>${office}</office>` : ''}
		${extra}
		${schedule ? `<schedule>${schedule}</schedule>` : ''}
		<createdAt>${createdAt}</createdAt>
		${parts}
	</position>`;
};

const personioXml = (positions: string[]) =>
	`<?xml version="1.0" encoding="UTF-8"?><workzag-jobs>${positions.join('')}</workzag-jobs>`;

const greenhouseRow = (change: object = {}) => ({
	id: 4201,
	title: 'Senior Software Engineer',
	absolute_url: 'https://n26.com/en-eu/careers/positions/4201',
	location: { name: 'Berlin, Germany' },
	offices: [{ name: 'Berlin', location: 'Berlin, Germany' }],
	first_published: '2026-12-18T11:00:00-05:00',
	updated_at: '2026-12-20T12:00:00-05:00',
	content: '&lt;p&gt;Build&amp;nbsp;banking tools.&lt;/p&gt;',
	...change
});

const recruiteeRow = (change: object = {}) => ({
	id: 9001,
	title: 'Software Engineer',
	careers_url: 'https://careers.bunq.com/o/software-engineer',
	locations: [{ name: 'Berlin', country: 'Germany', country_code: 'DE' }],
	remote: true,
	hybrid: false,
	on_site: false,
	employment_type_code: 'fulltime_permanent',
	published_at: '2026-12-24 12:38:44 UTC',
	description: '<p>Build mobile banking.</p>',
	requirements: '<p>TypeScript experience.</p>',
	...change
});

const ashbyRow = (change: object = {}) => ({
	id: 'ashby-1',
	title: 'Software Engineer',
	location: 'Berlin, Germany',
	secondaryLocations: [],
	address: { postalAddress: { addressCountry: 'Germany' } },
	workplaceType: 'Hybrid',
	employmentType: 'FullTime',
	publishedAt: '2026-12-19T10:00:00.000+00:00',
	isListed: true,
	jobUrl: 'https://jobs.ashbyhq.com/n8n/ashby-1',
	descriptionPlain: 'Build workflow automation.',
	...change
});

const emptyBoard = (url: URL) =>
	url.hostname === 'rest.arbeitsagentur.de'
		? Response.json({ maxErgebnisse: 0, woOutput: { bereinigterOrt: 'Berlin' } })
		: undefined;

function respond(handler: (url: URL) => Response | Promise<Response>) {
	request.mockImplementation((input) => {
		const url = input as URL;
		return Promise.resolve(emptyBoard(url) ?? handler(url));
	});
}

const brokenAnswers: [string, () => Response | Promise<Response>][] = [
	['is busy', () => new Response('slow down', { status: 429 })],
	['has an error', () => new Response(null, { status: 500 })],
	['sends nothing', () => new Response(null)],
	['redirects or cannot be reached', () => Promise.reject(new TypeError('fetch failed'))],
	['sends too much', () => new Response(new Uint8Array(10_000_001))]
];

beforeEach(() => vi.stubGlobal('fetch', request));
afterEach(() => {
	vi.unstubAllGlobals();
	request.mockReset();
});

describe('Personio', () => {
	it('previews with a single German request and copes with an empty list', async () => {
		const positions = Array.from({ length: 6 }, (_, index) =>
			personioPosition({ id: `${index + 1}`, name: `Role ${index}` })
		);
		respond(() => new Response(personioXml(positions)));
		expect(await runTask('company', { system: 'personio', slug: 'personio' }, signal)).toEqual({
			ok: true,
			data: { open: 6, titles: ['Role 0', 'Role 1', 'Role 2', 'Role 3', 'Role 4'] }
		});
		expect(asked().map((url) => url.href)).toEqual([
			'https://personio.jobs.personio.de/xml?language=de'
		]);

		respond(() => new Response('<workzag-jobs/>'));
		expect(await runTask('company', { system: 'personio', slug: 'empty' }, signal)).toEqual({
			ok: true,
			data: { open: 0, titles: [] }
		});
	});

	it('reads both languages, lets German win, takes English when German is empty, and maps every field', async () => {
		const de = personioXml([
			personioPosition({
				id: '1',
				name: 'Software Engineer (DE)',
				office: 'Munich Office',
				additionalOffices: ['Remote - EU'],
				schedule: 'full-time',
				descriptions: [
					{ name: 'Aufgaben', value: '<p>Deutsch <b>gewinnt</b>.</p>' },
					{ name: 'Empty', value: '   ' }
				]
			}),
			personioPosition({
				id: '2',
				name: 'Software Engineer (EN only)',
				office: 'Remote (Germany)',
				schedule: 'part-time',
				descriptions: [{ name: 'Empty', value: '' }]
			}),
			personioPosition({
				id: '3',
				name: 'Software Engineer (Flex)',
				office: '',
				schedule: 'full-or-part-time',
				omitDescriptions: true
			}),
			personioPosition({
				id: '4',
				name: 'Software Engineer (Poland)',
				office: 'Permanent remote (Poland)'
			}),
			personioPosition({ id: '5', name: 'Product Designer', office: 'Munich Office' }),
			personioPosition({ id: '../evil', name: 'Software Engineer (Bad Id)' })
		]);
		const en = personioXml([
			personioPosition({
				id: '1',
				name: 'Software Engineer (DE)',
				descriptions: [{ name: 'Tasks', value: '<p>English text.</p>' }]
			}),
			personioPosition({
				id: '2',
				name: 'Software Engineer (EN only)',
				descriptions: [
					{ name: '', value: '<p>Only English text.</p>' },
					{ name: 'Requirements', value: '<ul><li>TypeScript</li></ul>' }
				]
			})
		]);
		respond((url) => new Response(url.searchParams.get('language') === 'en' ? en : de));

		const reply = await found([personioCo]);
		const urls = asked()
			.filter(({ hostname }) => hostname.endsWith('.jobs.personio.de'))
			.map((url) => url.href);
		expect(urls).toEqual([
			'https://personio.jobs.personio.de/xml?language=de',
			'https://personio.jobs.personio.de/xml?language=en'
		]);
		expect(reply.jobs).toEqual([
			{
				id: 'personio-personio-1',
				source: 'personio',
				url: 'https://personio.jobs.personio.de/job/1',
				title: 'Software Engineer (DE)',
				company: 'Personio',
				place: 'Munich Office; Remote - EU',
				remote: 'partial',
				hours: 'full',
				published: '2026-12-20',
				text: 'Aufgaben\nDeutsch gewinnt.'
			},
			{
				id: 'personio-personio-2',
				source: 'personio',
				url: 'https://personio.jobs.personio.de/job/2',
				title: 'Software Engineer (EN only)',
				company: 'Personio',
				place: 'Remote (Germany)',
				remote: 'full',
				hours: 'part',
				published: '2026-12-20',
				text: 'Only English text.\n\nRequirements\nTypeScript'
			},
			{
				id: 'personio-personio-3',
				source: 'personio',
				url: 'https://personio.jobs.personio.de/job/3',
				title: 'Software Engineer (Flex)',
				company: 'Personio',
				place: '',
				remote: 'unknown',
				hours: 'unknown',
				published: '2026-12-20',
				text: ''
			}
		]);
		expect(reply.followed).toEqual({ missing: [], received: 5 });

		const fullOnly = await found([personioCo], { hours: 'full' });
		expect(fullOnly.jobs.map(({ id }) => id)).toEqual([
			'personio-personio-1',
			'personio-personio-3'
		]);
		expect(fullOnly.followed).toEqual({ missing: [], received: 5 });
	});

	it('keeps nested jobDescription names apart from the job title, and never expands XML entities', async () => {
		const xxe = `<?xml version="1.0"?>
			<!DOCTYPE x [
				<!ENTITY a "lol">
				<!ENTITY b "&a;&a;&a;&a;">
				<!ENTITY ext SYSTEM "http://127.0.0.1:9/secret">
			]>
			<workzag-jobs>
				<position>
					<id>77</id>
					<jobDescriptions>
						<jobDescription>
							<name>Nested heading</name>
							<value><![CDATA[<p>Body &b; &ext;</p>]]></value>
						</jobDescription>
					</jobDescriptions>
					<name>Software Engineer &b; &ext;</name>
					<office>Berlin</office>
					<createdAt>2026-12-20</createdAt>
				</position>
			</workzag-jobs>`;
		respond(() => new Response(xxe));
		const reply = await found([personioCo]);
		expect(reply.jobs).toHaveLength(1);
		expect(reply.jobs[0].title).toBe('Software Engineer &b; &ext;');
		expect(reply.jobs[0].text).toContain('Nested heading');
		expect(reply.jobs[0].text).not.toContain('lol');
		expect(asked().some(({ hostname }) => hostname === '127.0.0.1')).toBe(false);
	});

	it('counts the company as failed if one of the two language requests fails', async () => {
		respond((url) =>
			url.searchParams.get('language') === 'en'
				? new Response(null, { status: 500 })
				: new Response(personioXml([personioPosition()]))
		);
		const reply = await found([personioCo]);
		expect(reply.jobs).toEqual([]);
		expect(reply.followed).toEqual({ missing: ['Personio'], received: 0 });
	});

	it.each([
		...brokenAnswers,
		[
			'sends a web page instead of XML',
			() => new Response('<!doctype html><html><body>Hi</body></html>')
		],
		[
			'renames its positions',
			() => new Response('<workzag-jobs><job><id>1</id></job></workzag-jobs>')
		],
		[
			'changes its format',
			() => new Response(personioXml([personioPosition({ id: 'not-digits', name: '' })]))
		]
	])('names only the company that %s, and keeps the other', async (_name, answer) => {
		respond((url) =>
			url.hostname.startsWith('celonis.')
				? answer()
				: new Response(personioXml([personioPosition()]))
		);
		const reply = await found([personioCo, otherPersonio]);
		expect(reply.jobs.map(({ id }) => id)).toEqual(['personio-personio-101']);
		expect(reply.followed).toEqual({ missing: ['Celonis'], received: 1 });
	});
});

describe('Greenhouse', () => {
	it('previews without content=true and copes with an empty list', async () => {
		const rows = Array.from({ length: 6 }, (_, index) =>
			greenhouseRow({ id: index + 1, title: `Role ${index}` })
		);
		respond(() => Response.json({ jobs: rows }));
		expect(await runTask('company', { system: 'greenhouse', slug: 'n26' }, signal)).toEqual({
			ok: true,
			data: { open: 6, titles: ['Role 0', 'Role 1', 'Role 2', 'Role 3', 'Role 4'] }
		});
		expect(asked().map((url) => url.href)).toEqual([
			'https://boards-api.greenhouse.io/v1/boards/n26/jobs'
		]);

		respond(() => Response.json({ jobs: [] }));
		expect(await runTask('company', { system: 'greenhouse', slug: 'empty' }, signal)).toEqual({
			ok: true,
			data: { open: 0, titles: [] }
		});
	});

	it('decodes escaped markup once, keeps double-escaped tags visible, accepts https company links, and uses offices for Headquarter', async () => {
		respond(() =>
			Response.json({
				jobs: [
					greenhouseRow({
						id: 1,
						title: 'Software Engineer',
						absolute_url: 'https://n26.com/en-eu/careers/positions/1',
						location: { name: 'Berlin, Germany; Paris, France' },
						content:
							'&lt;p&gt;We&amp;nbsp;use &amp;lt;b&amp;gt;tags&amp;lt;/b&amp;gt;.&lt;/p&gt;&lt;script&gt;steal()&lt;/script&gt;'
					}),
					greenhouseRow({
						id: 2,
						title: 'Software Engineer (HQ DE)',
						location: { name: 'Headquarter' },
						offices: [{ name: 'Munich Office', location: 'Munich, Germany' }],
						first_published: null,
						updated_at: '2026-12-22T08:00:00Z',
						content: null
					}),
					greenhouseRow({
						id: 3,
						title: 'Software Engineer (HQ US)',
						location: { name: 'Headquarter' },
						offices: [{ name: 'NYC', location: 'New York, US' }]
					}),
					greenhouseRow({
						id: 4,
						title: 'Software Engineer (Office Only)',
						location: { name: '' },
						offices: [
							{ name: 'Remote, Germany', location: null },
							{ name: 'Berlin', location: 'Berlin, Germany' }
						]
					}),
					greenhouseRow({
						id: 5,
						title: 'Software Engineer (No Place)',
						location: null,
						offices: []
					}),
					greenhouseRow({
						id: 6,
						title: 'Software Engineer (HTTP)',
						absolute_url: 'http://n26.com/insecure'
					}),
					greenhouseRow({
						id: 7,
						title: 'Software Engineer (JS)',
						absolute_url: 'javascript:alert(1)'
					}),
					greenhouseRow({
						id: 8,
						title: 'Software Engineer (No Date)',
						first_published: null,
						updated_at: null
					}),
					greenhouseRow({ id: 9, title: 'Product Designer' })
				]
			})
		);

		const reply = await found([greenhouseCo]);
		const ghUrls = asked()
			.filter(({ hostname }) => hostname === 'boards-api.greenhouse.io')
			.map((url) => url.href);
		expect(ghUrls).toEqual(['https://boards-api.greenhouse.io/v1/boards/N26/jobs?content=true']);
		expect(reply.jobs).toEqual([
			{
				id: 'greenhouse-n26-2',
				source: 'greenhouse',
				url: 'https://n26.com/en-eu/careers/positions/4201',
				title: 'Software Engineer (HQ DE)',
				company: 'N26',
				place: 'Headquarter',
				remote: 'unknown',
				hours: 'unknown',
				published: '2026-12-22',
				text: ''
			},
			{
				id: 'greenhouse-n26-1',
				source: 'greenhouse',
				url: 'https://n26.com/en-eu/careers/positions/1',
				title: 'Software Engineer',
				company: 'N26',
				place: 'Berlin, Germany; Paris, France',
				remote: 'unknown',
				hours: 'unknown',
				published: '2026-12-18',
				text: 'We use <b>tags</b>.'
			},
			{
				id: 'greenhouse-n26-4',
				source: 'greenhouse',
				url: 'https://n26.com/en-eu/careers/positions/4201',
				title: 'Software Engineer (Office Only)',
				company: 'N26',
				place: 'Remote, Germany; Berlin, Germany',
				remote: 'partial',
				hours: 'unknown',
				published: '2026-12-18',
				text: 'Build banking tools.'
			},
			{
				id: 'greenhouse-n26-5',
				source: 'greenhouse',
				url: 'https://n26.com/en-eu/careers/positions/4201',
				title: 'Software Engineer (No Place)',
				company: 'N26',
				place: '',
				remote: 'unknown',
				hours: 'unknown',
				published: '2026-12-18',
				text: 'Build banking tools.'
			}
		]);
		expect(reply.jobs[1].text).not.toMatch(/<p>|&lt;|&nbsp;|steal/);
		expect(reply.followed).toEqual({ missing: [], received: 6 });
	});

	it.each([
		...brokenAnswers,
		['sends no JSON', () => new Response('<html>')],
		['changes its format', () => Response.json({ jobs: [{ wrong: 1 }] })],
		['renames its list', () => Response.json({ results: [] })]
	])('names only the company that %s, and keeps the other', async (_name, answer) => {
		respond((url) =>
			url.pathname.includes('/sumup/') ? answer() : Response.json({ jobs: [greenhouseRow()] })
		);
		const reply = await found([greenhouseCo, otherGreenhouse]);
		expect(reply.jobs.map(({ id }) => id)).toEqual(['greenhouse-n26-4201']);
		expect(reply.followed).toEqual({ missing: ['SumUp'], received: 1 });
	});
});

describe('Recruitee', () => {
	it('previews open jobs and copes with an empty list', async () => {
		const offers = Array.from({ length: 6 }, (_, index) =>
			recruiteeRow({ id: index + 1, title: `Role ${index}` })
		);
		respond(() => Response.json({ offers }));
		expect(await runTask('company', { system: 'recruitee', slug: 'bunq' }, signal)).toEqual({
			ok: true,
			data: { open: 6, titles: ['Role 0', 'Role 1', 'Role 2', 'Role 3', 'Role 4'] }
		});
		expect(asked().map((url) => url.href)).toEqual(['https://bunq.recruitee.com/api/offers/']);

		respond(() => Response.json({ offers: [] }));
		expect(await runTask('company', { system: 'recruitee', slug: 'empty' }, signal)).toEqual({
			ok: true,
			data: { open: 0, titles: [] }
		});
	});

	it('maps every field, puts Germany first among 27 countries, filters hours, and drops non-https links', async () => {
		const twentySeven = [
			...Array.from({ length: 14 }, (_, index) => ({
				name: `City ${index}`,
				country: 'Netherlands',
				country_code: 'NL'
			})),
			{ name: 'Berlin', country: 'Germany', country_code: 'DE' },
			...Array.from({ length: 12 }, (_, index) => ({
				name: `Town ${index}`,
				country: 'France',
				country_code: 'FR'
			}))
		];
		respond(() =>
			Response.json({
				offers: [
					recruiteeRow({
						id: 1,
						title: 'Software Engineer (27 Countries)',
						locations: twentySeven,
						remote: true,
						hybrid: false,
						on_site: false,
						employment_type_code: 'fulltime_permanent'
					}),
					recruiteeRow({
						id: 2,
						title: 'Software Engineer (Hybrid)',
						locations: [{ name: 'Munich, Germany', country: 'Germany', country_code: 'DE' }],
						remote: false,
						hybrid: true,
						on_site: false,
						employment_type_code: 'parttime_permanent',
						description: '<p>Build APIs.</p>',
						requirements: null
					}),
					recruiteeRow({
						id: 3,
						title: 'Software Engineer (On Site)',
						locations: [
							{ name: '', country: 'Germany', country_code: null },
							{ name: 'Remote', country: null, country_code: null }
						],
						remote: false,
						hybrid: false,
						on_site: true,
						employment_type_code: 'internship',
						description: null,
						requirements: null
					}),
					recruiteeRow({
						id: 4,
						title: 'Software Engineer (Unknown)',
						locations: [],
						remote: false,
						hybrid: false,
						on_site: false,
						employment_type_code: null
					}),
					recruiteeRow({
						id: 9,
						title: 'Software Engineer (Remote or On Site)',
						locations: [{ name: 'Hamburg', country: 'Germany', country_code: 'DE' }],
						remote: true,
						hybrid: false,
						on_site: true
					}),
					recruiteeRow({
						id: 5,
						title: 'Software Engineer (NL only)',
						locations: [{ name: 'Amsterdam', country: 'Netherlands', country_code: 'NL' }]
					}),
					recruiteeRow({
						id: 6,
						title: 'Software Engineer (HTTP)',
						careers_url: 'http://careers.bunq.com/o/bad'
					}),
					recruiteeRow({
						id: 7,
						title: 'Software Engineer (No Date)',
						published_at: null
					}),
					recruiteeRow({ id: 8, title: 'Product Designer' })
				]
			})
		);

		const reply = await found([recruiteeCo]);
		expect(reply.jobs).toEqual([
			{
				id: 'recruitee-bunq-1',
				source: 'recruitee',
				url: 'https://careers.bunq.com/o/software-engineer',
				title: 'Software Engineer (27 Countries)',
				company: 'bunq',
				place: 'Berlin, Germany; City 0, Netherlands; City 1, Netherlands; …',
				remote: 'full',
				hours: 'full',
				published: '2026-12-24',
				text: 'Build mobile banking.\n\nTypeScript experience.'
			},
			{
				id: 'recruitee-bunq-2',
				source: 'recruitee',
				url: 'https://careers.bunq.com/o/software-engineer',
				title: 'Software Engineer (Hybrid)',
				company: 'bunq',
				place: 'Munich, Germany',
				remote: 'partial',
				hours: 'part',
				published: '2026-12-24',
				text: 'Build APIs.'
			},
			{
				id: 'recruitee-bunq-3',
				source: 'recruitee',
				url: 'https://careers.bunq.com/o/software-engineer',
				title: 'Software Engineer (On Site)',
				company: 'bunq',
				place: 'Germany; Remote',
				remote: 'none',
				hours: 'unknown',
				published: '2026-12-24',
				text: ''
			},
			{
				id: 'recruitee-bunq-4',
				source: 'recruitee',
				url: 'https://careers.bunq.com/o/software-engineer',
				title: 'Software Engineer (Unknown)',
				company: 'bunq',
				place: '',
				remote: 'unknown',
				hours: 'unknown',
				published: '2026-12-24',
				text: 'Build mobile banking.\n\nTypeScript experience.'
			},
			{
				id: 'recruitee-bunq-9',
				source: 'recruitee',
				url: 'https://careers.bunq.com/o/software-engineer',
				title: 'Software Engineer (Remote or On Site)',
				company: 'bunq',
				place: 'Hamburg, Germany',
				remote: 'partial',
				hours: 'full',
				published: '2026-12-24',
				text: 'Build mobile banking.\n\nTypeScript experience.'
			}
		]);
		expect(reply.followed).toEqual({ missing: [], received: 7 });

		const partOnly = await found([recruiteeCo], { hours: 'part' });
		expect(partOnly.jobs.map(({ id }) => id)).toEqual([
			'recruitee-bunq-2',
			'recruitee-bunq-3',
			'recruitee-bunq-4'
		]);
		expect(partOnly.followed).toEqual({ missing: [], received: 7 });
	});

	it.each([
		...brokenAnswers,
		['answers 401 Unauthorized', () => new Response('Unauthorized', { status: 401 })],
		['sends no JSON', () => new Response('<html>')],
		['changes its format', () => Response.json({ offers: [{ wrong: 1 }] })],
		['renames its list', () => Response.json({ jobs: [] })]
	])('names only the company that %s, and keeps the other', async (_name, answer) => {
		respond((url) =>
			url.hostname.startsWith('mollie.') ? answer() : Response.json({ offers: [recruiteeRow()] })
		);
		const reply = await found([recruiteeCo, otherRecruitee]);
		expect(reply.jobs.map(({ id }) => id)).toEqual(['recruitee-bunq-9001']);
		expect(reply.followed).toEqual({ missing: ['Mollie'], received: 1 });
	});
});

describe('mixed search across all four systems', () => {
	it('returns matching jobs from all four systems and isolates one failing system', async () => {
		const answers = (url: URL) => {
			if (url.hostname === 'api.ashbyhq.com') return Response.json({ jobs: [ashbyRow()] });
			if (url.hostname.endsWith('.jobs.personio.de'))
				return new Response(personioXml([personioPosition()]));
			if (url.hostname === 'boards-api.greenhouse.io')
				return Response.json({ jobs: [greenhouseRow()] });
			if (url.hostname.endsWith('.recruitee.com'))
				return Response.json({ offers: [recruiteeRow()] });
			return new Response(null, { status: 404 });
		};
		respond(answers);

		const allFour = [company, personioCo, greenhouseCo, recruiteeCo];
		const reply = await found(allFour);
		expect(reply.jobs.map(({ source }) => source).sort()).toEqual([
			'ashby',
			'greenhouse',
			'personio',
			'recruitee'
		]);
		expect(reply.followed).toEqual({ missing: [], received: 4 });

		respond((url) =>
			url.hostname.endsWith('.recruitee.com')
				? new Response('Unauthorized', { status: 401 })
				: answers(url)
		);
		const partial = await found(allFour);
		expect(partial.jobs.map(({ source }) => source).sort()).toEqual([
			'ashby',
			'greenhouse',
			'personio'
		]);
		expect(partial.followed).toEqual({ missing: ['bunq'], received: 3 });
	});

	it('cancels a search or preview cleanly', async () => {
		const stop = new AbortController();
		request.mockImplementation((_url, options) => {
			stop.abort();
			return Promise.reject(options?.signal?.reason as Error);
		});
		expect(await find([personioCo, greenhouseCo, recruiteeCo], {}, stop.signal)).toEqual({
			ok: false,
			code: 'cancelled'
		});
		expect(await runTask('company', { system: 'greenhouse', slug: 'n26' }, stop.signal)).toEqual({
			ok: false,
			code: 'cancelled'
		});
	});
});
