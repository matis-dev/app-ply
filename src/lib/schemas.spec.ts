import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	analysis,
	company,
	companyJob,
	criteria,
	gemini,
	jobs,
	photo,
	questions,
	questionsFound,
	record,
	research,
	settings,
	suggestions
} from '../../tests/samples.ts';
import { toBase64 } from './base64';
import { newDocuments } from './documents/edit';
import { toSearch } from './jobs';
import {
	analysisReply,
	analysisSchema,
	ANSWER_MAX,
	answerReply,
	backupSchema,
	COMPANIES_MAX,
	companiesSchema,
	companyPreviewSchema,
	companyRequest,
	companySchema,
	cvLengths,
	defaultSettings,
	DETAILS_MAX,
	foundSchema,
	httpUrl,
	jobListSchema,
	lengthSchema,
	NOTES_MAX,
	OUTCOMES_MAX,
	outcomeSchema,
	outcomeTypes,
	PDF_MAX_BYTES,
	photoSchema,
	POSTING_MAX,
	QUESTIONS_FOUND_MAX,
	QUESTIONS_MAX,
	questionsReply,
	recordSchema,
	researchSchema,
	SECTION_MAX,
	sentSchema,
	settingsSchema,
	startupsReply,
	SUGGESTED_MAX,
	suggestionsSchema,
	suggestRequest,
	templateSchema
} from './schemas';
import { templateIds } from './templates';

describe('schemas', () => {
	it('accepts a complete record, with or without a link', () => {
		expect(recordSchema.safeParse(record).success).toBe(true);
		expect(recordSchema.safeParse({ ...record, url: undefined }).success).toBe(true);
	});
	it('accepts documents with and without a choice of certificates, but only of ids', () => {
		const accepts = (certificates?: string[]) =>
			recordSchema.safeParse({
				...record,
				documents: { ...newDocuments(analysis), certificates }
			}).success;
		expect([accepts(), accepts([]), accepts([record.id])]).toEqual([true, true, true]);
		expect(accepts(['../photo'])).toBe(false);
	});
	it('rejects a missing field, an extra key, and an over-long text', () => {
		expect(analysisSchema.safeParse({ ...analysis, role: undefined }).success).toBe(false);
		expect(analysisSchema.safeParse({ ...analysis, html: '<b>' }).success).toBe(false);
		const postingText = 'x'.repeat(POSTING_MAX + 1);
		expect(recordSchema.safeParse({ ...record, postingText }).success).toBe(false);
	});
	it('lets a saved analysis lack the facts of the posting, but not an answer of the AI', () => {
		const { postingFacts, ...earlier } = analysis;
		expect(analysisSchema.safeParse(earlier).success).toBe(true);
		expect(analysisReply.safeParse(earlier).success).toBe(false);
		for (const schema of [analysisSchema, analysisReply]) {
			const accepts = (change: object) =>
				schema.safeParse({ ...analysis, postingFacts: { ...postingFacts, ...change } }).success;
			expect(accepts({})).toBe(true);
			expect(accepts({ salary: '', closes: '', contact: '', reference: '' })).toBe(true);
			expect(accepts({ salary: undefined })).toBe(false);
			expect(accepts({ bonus: '1000 €' })).toBe(false);
			expect(accepts({ contact: 'x'.repeat(300) })).toBe(true);
			expect(accepts({ contact: 'x'.repeat(301) })).toBe(false);
			expect(schema.safeParse({ ...analysis, html: '<b>' }).success).toBe(false);
		}
	});
	it('lets a saved analysis lack asksFor, but not an answer of the AI', () => {
		const { asksFor, ...earlier } = analysis;
		expect(analysisSchema.safeParse(earlier).success).toBe(true);
		expect(recordSchema.safeParse({ ...record, analysis: earlier }).success).toBe(true);
		expect(analysisReply.safeParse(earlier).success).toBe(false);
		for (const schema of [analysisSchema, analysisReply]) {
			const accepts = (value: unknown) => schema.safeParse({ ...analysis, asksFor: value }).success;
			expect(accepts(asksFor)).toBe(true);
			expect(accepts([])).toBe(true);
			expect(accepts(Array<string>(12).fill('x'.repeat(300)))).toBe(true);
			expect(accepts(Array<string>(13).fill('x'))).toBe(false);
			expect(accepts(['x'.repeat(301)])).toBe(false);
			expect(accepts('Salary expectation')).toBe(false);
		}
	});
	it('accepts a record whose company was not looked up or not found', () => {
		for (const value of [undefined, { findings: [] }])
			expect(recordSchema.safeParse({ ...record, research: value }).success).toBe(true);
	});
	it('takes at most eight findings, and only web links as their source', () => {
		const [finding] = research.findings;
		const accepts = (findings: object[]) => researchSchema.safeParse({ findings }).success;
		expect(accepts(Array<object>(8).fill(finding))).toBe(true);
		expect(accepts(Array<object>(9).fill(finding))).toBe(false);
		for (const url of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', ''])
			expect(accepts([{ ...finding, url }]), url).toBe(false);
	});
	it('rejects a model name that is really a command-line flag', () => {
		expect(settingsSchema.safeParse({ ...settings, model: '--tools=default' }).success).toBe(false);
	});
	it('keeps the models and efforts of the providers apart', () => {
		const accepts = (value: object) => settingsSchema.safeParse(value).success;
		expect([settings, gemini].map(accepts)).toEqual([true, true]);
		expect(accepts({ ...gemini, model: 'opus' })).toBe(false);
		expect(accepts({ ...settings, model: 'gemini-4-neon' })).toBe(false);
		expect(accepts({ ...gemini, effort: 'max' })).toBe(false);
		expect(accepts({ ...gemini, provider: 'other' })).toBe(false);
		expect(accepts({ ...gemini, extra: 1 })).toBe(false);
	});
	it('starts each provider with its own defaults', () => {
		expect(defaultSettings('claude')).toEqual(settings);
		expect(defaultSettings('gemini')).toEqual(gemini);
	});
	it.each(['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'jobs.example'])(
		'rejects %s as a record link',
		(url) => expect(httpUrl.safeParse(url).success).toBe(false)
	);
	it('still accepts a record saved by the first version of the app', () => {
		// Frozen on purpose: do not build it from the samples, and do not update it.
		const saved = {
			id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0009',
			createdAt: '2026-12-01T10:00:00.000Z',
			status: 'considering',
			postingText: 'Frontend Engineer in Berlin.',
			analysis: {
				company: { name: 'Nordlicht', summary: 'Software.' },
				role: { title: 'Engineer', location: 'Berlin', schedule: 'Hybrid', focus: [], stack: [] },
				fit: { strengths: [], hurdles: [] },
				language: { posting: 'German', recommended: 'German', reason: 'The posting is German.' },
				verdict: { recommendation: 'consider', note: 'Check the commute.' }
			}
		};
		expect(recordSchema.parse(saved)).toEqual(saved);
	});
	it('ties the applied status to its date', () => {
		const accepts = (change: object) => recordSchema.safeParse({ ...record, ...change }).success;
		expect(accepts({ status: 'applied', appliedAt: '2026-12-20' })).toBe(true);
		expect(accepts({ status: 'applied' })).toBe(false);
		expect(accepts({ appliedAt: '2026-12-20' })).toBe(false);
		expect(accepts({ status: 'applied', appliedAt: '20.12.2026' })).toBe(false);
	});
	it('accepts valid outcomes only on an applied application, and rejects malformed or excessive ones', () => {
		const applied = { ...record, status: 'applied' as const, appliedAt: '2026-12-20' };
		const accepts = (outcomes: unknown, base: object = applied) =>
			recordSchema.safeParse({ ...base, outcomes }).success;
		const day = (index: number) => {
			const date = new Date(Date.UTC(2026, 0, 1 + index));
			return date.toISOString().slice(0, 10);
		};
		expect(accepts(undefined)).toBe(true);
		expect(accepts([])).toBe(true);
		expect(
			accepts(outcomeTypes.map((type, index) => ({ type, date: `2027-01-0${index + 1}` })))
		).toBe(true);
		expect(
			accepts(
				Array.from({ length: OUTCOMES_MAX }, (_, index) => ({
					type: 'interview',
					date: day(index)
				}))
			)
		).toBe(true);

		expect(outcomeSchema.safeParse({ type: 'hired', date: '2026-12-21' }).success).toBe(false);
		expect(outcomeSchema.safeParse({ type: '__proto__', date: '2026-12-21' }).success).toBe(false);
		for (const badDate of ['2026-02-30', '2026-02-29', '2026-13-01', '21.12.2026', ''])
			expect(outcomeSchema.safeParse({ type: 'interview', date: badDate }).success, badDate).toBe(
				false
			);
		expect(
			outcomeSchema.safeParse({ type: 'interview', date: '2026-12-21', note: 'extra' }).success
		).toBe(false);
		expect(
			accepts([
				{ type: 'interview', date: '2026-12-21' },
				{ type: 'interview', date: '2026-12-21' }
			])
		).toBe(false);
		expect(
			accepts(
				Array.from({ length: OUTCOMES_MAX + 1 }, (_, index) => ({
					type: 'interview',
					date: day(index)
				}))
			)
		).toBe(false);
		expect(accepts([{ type: 'interview', date: '2026-12-21' }], record)).toBe(false);
		expect(accepts([], record)).toBe(false);
	});
	it('accepts a follow-up day or null only on an applied application, and rejects invalid dates', () => {
		const applied = { ...record, status: 'applied' as const, appliedAt: '2026-12-20' };
		const accepts = (followUpOn: unknown, base: object = applied) =>
			recordSchema.safeParse({ ...base, followUpOn }).success;

		expect(accepts(undefined)).toBe(true);
		expect(accepts('2027-01-04')).toBe(true);
		expect(accepts(null)).toBe(true);

		for (const bad of ['2026-02-30', '2026-02-29', '2026-13-01', '04.01.2027', '10000-01-01', ''])
			expect(accepts(bad), bad).toBe(false);
		expect(accepts('2027-01-04', record)).toBe(false);
		expect(accepts(null, record)).toBe(false);
	});
	it('accepts optional notes up to NOTES_MAX on both statuses and refuses overlong or non-string values', () => {
		const applied = { ...record, status: 'applied' as const, appliedAt: '2026-12-20' };
		const accepts = (notes: unknown, base: object = record) =>
			recordSchema.safeParse({ ...base, notes }).success;

		for (const base of [record, applied]) {
			expect(accepts(undefined, base)).toBe(true);
			expect(accepts('', base)).toBe(true);
			expect(accepts('Line one\n<b>Line two</b>', base)).toBe(true);
			expect(accepts('x'.repeat(NOTES_MAX), base)).toBe(true);
			expect(accepts('x'.repeat(NOTES_MAX + 1), base)).toBe(false);
			for (const bad of [null, 42, true, ['note'], { text: 'note' }])
				expect(accepts(bad, base), JSON.stringify(bad)).toBe(false);
		}
	});
	it('accepts questions on both statuses, up to each limit, and refuses unknown keys and values', () => {
		const applied = { ...record, status: 'applied' as const, appliedAt: '2026-12-20' };
		const [first] = questions;
		const answer = { current: 'x'.repeat(ANSWER_MAX), previous: '', request: '' };
		const accepts = (change: object, base: object = record) =>
			recordSchema.safeParse({
				...base,
				questions: { pasted: '', list: questions, running: false, ...change }
			}).success;
		for (const base of [record, applied]) {
			expect(accepts({}, base)).toBe(true);
			expect(accepts({ pasted: 'x'.repeat(SECTION_MAX) }, base)).toBe(true);
			expect(accepts({ pasted: 'x'.repeat(SECTION_MAX + 1) }, base)).toBe(false);
		}
		const full = { ...first, details: 'x'.repeat(DETAILS_MAX), answer };
		const many = (length: number) =>
			Array.from({ length }, () => ({ ...full, id: crypto.randomUUID() }));
		expect(accepts({ list: many(QUESTIONS_MAX) })).toBe(true);
		expect(accepts({ list: many(QUESTIONS_MAX + 1) })).toBe(false);
		for (const bad of [
			{ details: 'x'.repeat(DETAILS_MAX + 1) },
			{ answer: { ...answer, current: 'x'.repeat(ANSWER_MAX + 1) } },
			{ id: '1' },
			{ text: ' ' },
			{ support: 'great' },
			{ score: 5 }
		])
			expect(accepts({ list: [{ ...first, ...bad }] }), JSON.stringify(bad)).toBe(false);
	});
	it('refuses a restored application in which two questions share an id', () => {
		const [first, second] = questions;
		const withList = (list: object[]) => ({
			...record,
			questions: { pasted: '', list, running: false }
		});
		expect(recordSchema.safeParse(withList([first, second])).success).toBe(true);
		const twice = withList([first, { ...second, id: first.id }]);
		expect(recordSchema.safeParse(twice).success).toBe(false);
	});
	it('takes only a complete list of questions and a written answer from the AI', () => {
		expect(questionsReply.safeParse(questionsFound).success).toBe(true);
		expect(questionsReply.safeParse({ shared: '', questions: [] }).success).toBe(true);
		const [first] = questionsFound.questions;
		for (const bad of [
			{ questions: questionsFound.questions },
			{ shared: '', questions: Array(QUESTIONS_FOUND_MAX + 1).fill(first) },
			{ shared: '', questions: [{ ...first, asks: Array(5).fill('Who?') }] },
			{ shared: '', questions: [{ ...first, id: questions[0].id }] }
		])
			expect(questionsReply.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
		expect(answerReply.parse({ answer: ' Text\n' })).toEqual({ answer: 'Text' });
		expect(answerReply.safeParse({ answer: ' \n' }).success).toBe(false);
	});
	it('accepts re-analysis fields on both statuses and refuses extra keys or unsafe links in previousAnalysis', () => {
		const applied = { ...record, status: 'applied' as const, appliedAt: '2026-12-20' };
		const full = {
			analysedAt: '2026-12-27T10:00:00.000Z',
			previousAnalysis: { analysis, research, analysedAt: '2026-12-10T10:00:00.000Z' },
			analysing: true
		};
		for (const base of [record, applied]) {
			expect(recordSchema.safeParse(base).success).toBe(true);
			expect(recordSchema.safeParse({ ...base, ...full }).success).toBe(true);
			expect(
				recordSchema.safeParse({ ...base, previousAnalysis: { analysis }, analysing: false })
					.success
			).toBe(true);
		}
		expect(
			recordSchema.safeParse({
				...record,
				previousAnalysis: { analysis, extra: 1 }
			}).success
		).toBe(false);
		expect(
			recordSchema.safeParse({
				...record,
				previousAnalysis: {
					analysis,
					research: { findings: [{ text: 'Bad link', url: 'javascript:alert(1)' }] }
				}
			}).success
		).toBe(false);
		expect(recordSchema.safeParse({ ...record, analysedAt: '27.12.2026' }).success).toBe(false);
		expect(recordSchema.safeParse({ ...record, analysing: 'yes' }).success).toBe(false);
	});
	it('accepts every known template and rejects unknown names', () => {
		for (const id of templateIds) expect(templateSchema.safeParse(id).success, id).toBe(true);
		for (const bad of ['', 'modern', 'Styled', '__proto__'])
			expect(templateSchema.safeParse(bad).success, bad).toBe(false);
	});
	it('accepts every known CV length and rejects unknown values', () => {
		for (const length of cvLengths)
			expect(lengthSchema.safeParse(length).success, length).toBe(true);
		for (const bad of ['', 'two', 'One', '__proto__'])
			expect(lengthSchema.safeParse(bad).success, bad).toBe(false);
		const base = {
			app: 'app-ply',
			version: 1,
			exportedAt: '2026-12-23T10:00:00.000Z',
			records: []
		};
		expect(backupSchema.safeParse(base).success).toBe(true);
		expect(backupSchema.safeParse({ ...base, app: 'apply' }).success).toBe(true);
		for (const app of ['other', '', '__proto__'])
			expect(backupSchema.safeParse({ ...base, app }).success, app).toBe(false);
		expect(backupSchema.safeParse({ ...base, length: 'more' }).success).toBe(true);
		expect(backupSchema.safeParse({ ...base, length: 'two' }).success).toBe(false);
	});
	it('accepts an embedded image as the photo, and nothing that could load or run', () => {
		expect(photoSchema.safeParse(photo).success).toBe(true);
		for (const value of [
			'data:image/svg+xml;base64,PHN2Zz4=',
			'data:text/html;base64,PGI+',
			'file:///etc/passwd',
			'https://example.com/me.png',
			`${photo}" onerror="alert(1)`,
			`${photo}\n`
		])
			expect(photoSchema.safeParse(value).success, value).toBe(false);
	});
	it('still accepts a backup saved before sent files existed', () => {
		const saved = JSON.parse(readFileSync('tests/backup-slice-2.json', 'utf8')) as unknown;
		expect(backupSchema.safeParse(saved).success).toBe(true);
	});
	it('allows a sent file up to PDF_MAX_BYTES both in storage and in a backup', () => {
		const exact = new Uint8Array(PDF_MAX_BYTES);
		const over = new Uint8Array(PDF_MAX_BYTES + 1);
		const savedAt = '2026-12-26T10:00:00.000Z';
		expect(
			sentSchema.safeParse({
				savedAt,
				files: [{ type: 'letter', name: 'Alex_Cover-letter_Nordlicht.pdf', bytes: exact }]
			}).success
		).toBe(true);
		for (const bytes of [new Uint8Array(0), over])
			expect(
				sentSchema.safeParse({
					savedAt,
					files: [{ type: 'letter', name: 'Alex_Cover-letter_Nordlicht.pdf', bytes }]
				}).success
			).toBe(false);
		const backupWith = (bytes: Uint8Array) =>
			backupSchema.safeParse({
				app: 'app-ply',
				version: 1,
				exportedAt: savedAt,
				records: [],
				sent: [
					{
						id: record.id,
						savedAt,
						files: [
							{ type: 'letter', name: 'Alex_Cover-letter_Nordlicht.pdf', data: toBase64(bytes) }
						]
					}
				]
			}).success;
		expect(backupWith(exact)).toBe(true);
		expect(backupWith(over)).toBe(false);
	});
	it('a backup file with one endless run of padding does not freeze the page', () => {
		const data = `${'='.repeat(40_000)}A`;
		const id = record.id;
		const savedAt = '2026-12-26T10:00:00.000Z';
		const base = { app: 'app-ply', version: 1, exportedAt: savedAt, records: [] };
		const start = performance.now();
		for (const hostile of [
			{ certificates: [{ id, name: 'Zeugnis', pages: 1, data }] },
			{ sent: [{ id, savedAt, files: [{ type: 'cv', name: 'Alex_CV.pdf', data }] }] }
		])
			expect(backupSchema.safeParse({ ...base, ...hostile }).success).toBe(false);
		expect(performance.now() - start).toBeLessThan(500);
	});
	it('validates followed companies, duplicates regardless of case, limits, and previews', () => {
		expect(companySchema.safeParse(company).success).toBe(true);
		expect(companySchema.safeParse({ system: 'ashby', slug: 'a', name: 'A' }).success).toBe(true);
		expect(companySchema.safeParse({ system: 'ashby', slug: 'a-b', name: 'A B' }).success).toBe(
			true
		);
		expect(
			companySchema.safeParse({ system: 'ashby', slug: 'a'.repeat(100), name: 'x'.repeat(100) })
				.success
		).toBe(true);
		for (const bad of [
			{ ...company, system: 'other' },
			{ ...company, slug: '' },
			{ ...company, slug: '-n8n' },
			{ ...company, slug: 'n8n-' },
			{ ...company, slug: 'a'.repeat(101) },
			{ ...company, slug: 'a%2Fb' },
			{ ...company, slug: 'a.b' },
			{ ...company, slug: 'a b' },
			{ ...company, name: '   ' },
			{ ...company, name: 'x'.repeat(101) },
			{ ...company, extra: 1 }
		])
			expect(companySchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);

		for (const system of ['ashby', 'personio', 'greenhouse', 'recruitee'] as const) {
			expect(companySchema.safeParse({ system, slug: 'n26', name: 'N26' }).success, system).toBe(
				true
			);
			expect(companyRequest.safeParse({ system, slug: 'n26' }).success, system).toBe(true);
		}
		expect(
			companiesSchema.safeParse([
				{ system: 'ashby', slug: 'n26', name: 'N26' },
				{ system: 'greenhouse', slug: 'n26', name: 'N26' }
			]).success
		).toBe(true);
		expect(
			companiesSchema.safeParse([company, { ...company, slug: 'N8N', name: 'N8N' }]).success
		).toBe(false);
		const atLimit = Array.from({ length: COMPANIES_MAX }, (_, index) => ({
			system: 'ashby' as const,
			slug: `co-${index}`,
			name: `Co ${index}`
		}));
		expect(companiesSchema.safeParse(atLimit).success).toBe(true);
		expect(
			companiesSchema.safeParse([...atLimit, { system: 'ashby', slug: 'extra', name: 'Extra' }])
				.success
		).toBe(false);

		expect(companyRequest.safeParse({ system: 'ashby', slug: 'n8n' }).success).toBe(true);
		expect(companyRequest.safeParse({ system: 'ashby', slug: 'n8n', name: 'n8n' }).success).toBe(
			false
		);
		expect(companyPreviewSchema.safeParse({ open: 0, titles: [] }).success).toBe(true);
		expect(
			companyPreviewSchema.safeParse({ open: 6, titles: ['a', 'b', 'c', 'd', 'e'] }).success
		).toBe(true);
		for (const bad of [
			{ open: -1, titles: [] },
			{ open: 1, titles: [''] },
			{ open: 6, titles: ['a', 'b', 'c', 'd', 'e', 'f'] }
		])
			expect(companyPreviewSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
	});
	it('still accepts a stored job list without followed, and restricts missing to boards', () => {
		const oldList = {
			jobs: jobs.map((job) => ({ ...job, isNew: false })),
			missing: ['jobicy'],
			days: 28,
			searchedAt: '2026-12-20T09:00:00.000Z',
			language: 'any'
		};
		expect(jobListSchema.safeParse(oldList).success).toBe(true);
		expect(
			jobListSchema.safeParse({
				...oldList,
				jobs: [...oldList.jobs, { ...companyJob, isNew: true }],
				followed: { missing: ['n8n'], leftOut: 4 }
			}).success
		).toBe(true);
		for (const system of ['ashby', 'personio', 'greenhouse', 'recruitee'])
			expect(foundSchema.safeParse({ jobs: [], missing: [system], days: 28 }).success, system).toBe(
				false
			);
		expect(
			foundSchema.safeParse({
				jobs: [],
				missing: [],
				followed: { missing: ['n8n'], leftOut: -1 },
				days: 28
			}).success
		).toBe(false);
	});
	it('takes only whole counts of known boards, and a sent search without a profile', () => {
		const found = { jobs: [], missing: [], days: 28 };
		const accepts = (change: object) => foundSchema.safeParse({ ...found, ...change }).success;
		expect(accepts({ received: { jobicy: { count: 0, more: false } } })).toBe(true);
		expect(accepts({ followed: { missing: [], received: 3 } })).toBe(true);
		for (const count of [-1, 1.5, '3'])
			expect(accepts({ received: { jobicy: { count, more: false } } }), String(count)).toBe(false);
		expect(accepts({ received: { ashby: { count: 1, more: false } } })).toBe(false);
		expect(accepts({ followed: { missing: [], received: -1 } })).toBe(false);

		const sent = toSearch(criteria, [company]);
		const stored = { ...found, searchedAt: '2026-12-20T09:00:00.000Z', language: 'any' };
		expect(jobListSchema.safeParse({ ...stored, sent }).success).toBe(true);
		const harmful = { ...stored, sent: { ...sent, profile: 'React since 2022' } };
		expect(jobListSchema.safeParse(harmful).success).toBe(false);
	});
	it('validates suggestion requests, AI replies, and results, and refuses profiles or oversize input', () => {
		const valid = { settings, field: 'climate tech, Berlin', followed: ['n8n'] };
		expect(suggestRequest.safeParse(valid).success).toBe(true);
		expect(suggestRequest.safeParse({ settings, field: '  ', followed: [] }).success).toBe(true);
		expect(
			suggestRequest.safeParse({
				settings,
				field: 'x'.repeat(200),
				followed: Array.from({ length: COMPANIES_MAX }, (_, i) => `Co ${i}`)
			}).success
		).toBe(true);
		for (const bad of [
			{ ...valid, profile: 'My CV' },
			{ ...valid, posting: 'A job' },
			{ ...valid, field: 'x'.repeat(201) },
			{ ...valid, followed: Array.from({ length: COMPANIES_MAX + 1 }, (_, i) => `Co ${i}`) },
			{ ...valid, followed: ['   '] },
			{ ...valid, extra: 1 }
		])
			expect(suggestRequest.safeParse(bad).success, JSON.stringify(bad)).toBe(false);

		const raw = {
			name: 'Peec AI',
			about: 'Tracks AI search answers.',
			url: 'https://ranking.example/startups',
			website: 'not a link'
		};
		expect(startupsReply.safeParse({ startups: Array(SUGGESTED_MAX).fill(raw) }).success).toBe(
			true
		);
		expect(startupsReply.safeParse({ startups: Array(SUGGESTED_MAX + 1).fill(raw) }).success).toBe(
			false
		);
		expect(
			startupsReply.safeParse({ startups: [{ ...raw, url: 'javascript:alert(1)' }] }).success
		).toBe(false);
		expect(startupsReply.safeParse({ startups: [{ ...raw, about: '' }] }).success).toBe(false);

		expect(suggestionsSchema.safeParse(suggestions).success).toBe(true);
		expect(suggestionsSchema.safeParse({ startups: [], complete: false }).success).toBe(true);
		expect(
			suggestionsSchema.safeParse({
				...suggestions,
				startups: [{ ...suggestions.startups[0], website: 'javascript:alert(1)' }]
			}).success
		).toBe(false);
		expect(
			suggestionsSchema.safeParse({
				...suggestions,
				startups: Array(SUGGESTED_MAX + 1).fill(suggestions.startups[0])
			}).success
		).toBe(false);
	});
});
