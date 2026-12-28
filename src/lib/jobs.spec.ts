import { describe, expect, it } from 'vitest';
import { criteria, jobs, record } from '../../tests/samples.ts';
import {
	arrange,
	companyKey,
	inOtherLanguage,
	knownAs,
	knownByLink,
	knownByName,
	knownJobs,
	languageOf,
	linkKey,
	merge,
	nameKey,
	nextToCompare,
	postingText,
	sameJobElsewhere,
	titleKey,
	toMatch,
	toSearch,
	withoutRatings,
	withRatings,
	withTexts
} from './jobs';
import { FOUND_MAX, JOBS_MAX, jobsRequest, MATCH_TEXT_MAX, type Job } from './schemas';

const now = Date.parse('2026-12-21T09:00:00Z');
const [first, second, third] = jobs;
const list = (found: Job[] = jobs, excluded: string[] = []) =>
	arrange(found, { excluded }, undefined, now);
const ids = (found: { id: string }[]) => found.map(({ id }) => id);

describe('what the job boards get', () => {
	it('holds neither the excluded words nor the language', () => {
		const search = toSearch({ ...criteria, excluded: ['Secret Ltd'], language: 'de' });
		expect(jobsRequest.parse(search)).toEqual({
			titles: ['Frontend Developer'],
			place: { name: '10115 Berlin', radius: 25 },
			remoteGermany: true,
			remoteEurope: false,
			hours: 'any',
			noAgencies: false
		});
	});
	it('leaves out a place that is not wanted', () => {
		expect(toSearch({ ...criteria, near: false })).not.toHaveProperty('place');
	});
});

describe('the list', () => {
	it('is sorted by date and holds each job once, preferably with its text', () => {
		const copy = { ...second, id: 'jobicy-9', title: ' web  ENGINEER', text: undefined };
		expect(ids(merge([third, copy, second, first]))).toEqual(ids([first, second, third]));
		expect(ids(merge([second, copy]))).toEqual([second.id]);
		expect(ids(merge([copy, { ...copy, id: 'jobicy-10' }]))).toEqual(['jobicy-9']);
		expect(merge([])).toEqual([]);
	});
	it('joins copies that differ only in a gender addition or legal form, and keeps other places or titles', () => {
		const copy = {
			...first,
			id: 'himalayas-copy',
			title: 'Frontend Developer',
			company: 'Nordlicht Software SE',
			text: 'Full posting'
		};
		const otherPlace = { ...copy, id: 'himalayas-munich', place: 'Munich' };
		expect(ids(merge([first, copy, otherPlace]))).toEqual(['himalayas-copy', 'himalayas-munich']);

		const noCompanyA = { ...first, id: 'jobicy-a', company: '', title: 'Frontend Developer' };
		const noCompanyB = { ...first, id: 'jobicy-b', company: '', title: 'Backend Developer' };
		expect(ids(merge([noCompanyA, noCompanyB]))).toEqual(['jobicy-a', 'jobicy-b']);
	});
	it('never holds an id twice, because the page could not show such a list', () => {
		const moved = { ...first, place: 'Potsdam' };
		expect(merge([first, moved])).toEqual([first]);
	});
	const many = (length: number) =>
		Array.from({ length }, (_, index) => ({
			...first,
			id: `jobicy-${index}`,
			title: `Job ${index}`,
			published: index ? '2026-12-20' : '2026-12-01'
		}));
	it('keeps the newest when there are too many', () => {
		const found = merge(many(FOUND_MAX + 1));
		expect(found).toHaveLength(FOUND_MAX);
		expect(ids(found)).not.toContain('jobicy-0');
		expect(ids(list(found))).toEqual(ids(found.slice(0, 300)));
	});
	it('gives the place of a job that is left out to the next one', () => {
		const found = merge(many(JOBS_MAX + 1));
		expect(ids(list(found))).not.toContain('jobicy-0');
		expect(ids(list(found, ['Job 7']))).toContain('jobicy-0');
	});
	it('drops postings older than four weeks', () => {
		expect(list([{ ...first, published: '2026-11-20' }])).toEqual([]);
		expect(list([{ ...first, published: '2026-11-23' }])).toHaveLength(1);
	});
	it.each([
		['Java', 'JavaScript Developer', true],
		['Java', 'Java-Entwickler', false],
		['java', 'Senior JAVA Developer', false],
		['C', 'C++ Developer', true],
		['C++', 'C++ Developer', false],
		['C++', 'C Developer', true],
		['Müller', 'Entwickler bei Müllerei', true],
		['Kiosk Labs', 'Developer', false]
	])('with "%s" excluded, "%s" stays: %s', (word, title, stays) => {
		const job = { ...first, title, company: 'Kiosk Labs' };
		expect(list([job], [word])).toHaveLength(stays ? 1 : 0);
	});
	it('marks what the list before did not hold, and nothing on the first search', () => {
		expect(list().map(({ isNew }) => isNew)).toEqual([false, false, false]);
		const later = arrange(jobs, criteria, [{ ...first, isNew: true }], now);
		expect(later.map(({ isNew }) => isNew)).toEqual([false, true, true]);
		expect(arrange([], criteria)).toEqual([]);
	});
});

it('keeps the text and the rating of a job it already knew', () => {
	const rating = { fit: 'good' as const, reason: 'Yes.' };
	const before = [
		{ ...first, text: 'Loaded', isNew: true, rating },
		{ ...second, text: 'Old', isNew: false }
	];
	const [one, two] = arrange(jobs, criteria, before, now);
	expect(one).toEqual({ ...first, text: 'Loaded', rating, isNew: false });
	expect(two).toEqual({ ...second, isNew: false });
	expect(withoutRatings([one])[0].rating).toBeUndefined();
});

describe('the language of a posting', () => {
	it('is found in German and English texts, and left open otherwise', () => {
		expect(languageOf(second.text!)).toBe('de');
		expect(languageOf(third.text!)).toBe('en');
		expect(languageOf('Zażółć gęślą jaźń.')).toBeUndefined();
		expect(languageOf(`${second.text} ${third.text}`)).toBeUndefined();
		expect(languageOf('')).toBeUndefined();
	});
	it('counts against a job only when it is clear', () => {
		expect(inOtherLanguage(third, 'de')).toBe(true);
		expect(inOtherLanguage(second, 'de')).toBe(false);
		expect(inOtherLanguage(third, 'any')).toBe(false);
		expect(inOtherLanguage(first, 'en')).toBe(false);
	});
});

describe('known jobs by link', () => {
	const base = 'https://jobs.example/frontend';

	it('treats links that differ only in a fragment, tracking parameters, or space encoding as one job', () => {
		expect(linkKey(`${base}#apply`)).toBe(linkKey(base));
		expect(linkKey(`${base}?utm_source=api`)).toBe(linkKey(base));
		expect(linkKey(`${base}?UTM_Medium=email&gh_src=board#apply`)).toBe(linkKey(base));
		expect(linkKey(`${base}?q=a%20b`)).toBe(linkKey(`${base}?q=a+b&utm_source=x`));
		expect(linkKey(`${base}?gh_jid=1`)).not.toBe(linkKey(`${base}?gh_jid=2`));
		expect(linkKey(`${base}?ref=1`)).not.toBe(linkKey(base));
		expect(linkKey('https://jobs.example/backend')).not.toBe(linkKey(base));
		expect(linkKey('not a link')).toBe('not a link');
	});

	it('skips applications without a link and prefers applied over analysed, then the newer one', () => {
		const older = {
			...record,
			id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0001',
			createdAt: '2026-12-01T10:00:00.000Z',
			url: `${base}?utm_source=api`
		};
		const newer = {
			...record,
			id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
			createdAt: '2026-12-05T10:00:00.000Z',
			url: `${base}#apply`
		};
		const appliedOlder = {
			...older,
			status: 'applied' as const,
			appliedAt: '2026-12-02'
		};
		const appliedNewer = {
			...newer,
			status: 'applied' as const,
			appliedAt: '2026-12-06'
		};
		const withoutLink = {
			...record,
			id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0003',
			url: undefined
		};

		expect(knownByLink([withoutLink]).size).toBe(0);
		expect(knownByLink([older, newer]).get(linkKey(base))?.id).toBe(newer.id);
		expect(knownByLink([newer, older]).get(linkKey(base))?.id).toBe(newer.id);
		expect(knownByLink([appliedOlder, newer]).get(linkKey(base))?.id).toBe(appliedOlder.id);
		expect(knownByLink([newer, appliedOlder]).get(linkKey(base))?.id).toBe(appliedOlder.id);
		expect(knownByLink([older, appliedNewer]).get(linkKey(base))?.id).toBe(appliedNewer.id);
		expect(knownByLink([appliedNewer, older]).get(linkKey(base))?.id).toBe(appliedNewer.id);
		expect(knownByLink([appliedOlder, appliedNewer]).get(linkKey(base))?.id).toBe(appliedNewer.id);
	});
});

describe('known jobs by title and company', () => {
	const withNames = (
		id: string,
		title: string,
		company: string,
		extra: Partial<typeof record> = {}
	) => ({
		...record,
		id,
		...extra,
		analysis: {
			...record.analysis,
			company: { ...record.analysis.company, name: company },
			role: { ...record.analysis.role, title }
		}
	});

	it.each([
		'Frontend Developer',
		'frontend  DEVELOPER',
		'Frontend Developer (m/w/d)',
		'Frontend Developer (w|m|d)',
		'Frontend Developer (m/w/div)',
		'Frontend Developer (gn)',
		'Frontend Developer (all genders)',
		'Frontend Developer m/w/d'
	])('treats "%s" as the same title', (title) => {
		expect(titleKey(title)).toBe('frontend developer');
	});

	it('keeps languages, bracketed seniority, and symbol-only titles apart', () => {
		expect(titleKey('C++ Developer')).toBe('c++ developer');
		expect(titleKey('C# Developer')).toBe('c# developer');
		expect(titleKey('C Developer')).toBe('c developer');
		expect(titleKey('(Junior) Developer')).toBe('junior developer');
		expect(titleKey('Developer')).toBe('developer');
		expect(titleKey('★')).toBe('★');
		expect(titleKey('★★')).toBe('★★');
	});

	it.each([
		['Nordlicht', 'nordlicht'],
		['Nordlicht GmbH', 'nordlicht'],
		['NORDLICHT SE', 'nordlicht'],
		['Nordlicht GmbH & Co. KG', 'nordlicht'],
		['Nordlicht UG (haftungsbeschränkt)', 'nordlicht'],
		['E.ON SE', 'eon'],
		['EON', 'eon']
	])('strips legal forms and dots from "%s" → "%s"', (company, expected) => {
		expect(companyKey(company)).toBe(expected);
	});

	it('keeps different companies and bare legal forms apart', () => {
		expect(companyKey('Nordlicht GmbH')).toBe('nordlicht');
		expect(companyKey('Nordlicht Software GmbH')).toBe('nordlicht software');
		expect(companyKey('GmbH')).toBe('gmbh');
		expect(companyKey('AG')).toBe('ag');
	});

	it('skips missing or unstated names and prefers applied over analysed, then the newer one', () => {
		const emptyCompany = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0011',
			'Frontend Developer',
			''
		);
		const unstatedCompany = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0012',
			'Frontend Developer',
			'Not stated'
		);
		const unstatedTitle = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0013',
			'Not stated',
			'Nordlicht GmbH'
		);
		const dotsCompany = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0014',
			'Frontend Developer',
			'...'
		);
		expect(knownByName([emptyCompany, unstatedCompany, unstatedTitle, dotsCompany]).size).toBe(0);

		const older = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0021',
			'Frontend Developer',
			'Nordlicht GmbH',
			{ createdAt: '2026-12-01T10:00:00.000Z' }
		);
		const newer = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0022',
			'Frontend  developer (m/w/d)',
			'Nordlicht SE',
			{ createdAt: '2026-12-05T10:00:00.000Z' }
		);
		const appliedOlder = { ...older, status: 'applied' as const, appliedAt: '2026-12-02' };
		const key = 'frontend developer\nnordlicht';
		expect(nameKey({ title: 'Frontend Developer (m/w/d)', company: 'Nordlicht GmbH' })).toBe(key);
		expect(knownByName([older, newer]).get(key)?.id).toBe(newer.id);
		expect(knownByName([newer, older]).get(key)?.id).toBe(newer.id);
		expect(knownByName([appliedOlder, newer]).get(key)?.id).toBe(appliedOlder.id);
		expect(knownByName([newer, appliedOlder]).get(key)?.id).toBe(appliedOlder.id);
	});

	it('marks a known link as certain, another link with the same name as possible, and otherwise neither', () => {
		const byLinkRecord = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0031',
			'Other Role',
			'Other GmbH',
			{ url: `${first.url}?utm_source=api` }
		);
		const byNameRecord = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0032',
			'Frontend  developer',
			'Nordlicht Software SE',
			{ url: 'https://company.example/careers/frontend' }
		);
		const both = knownJobs([byLinkRecord, byNameRecord]);
		expect(knownAs(first, both)).toEqual({ certain: byLinkRecord });

		const onlyName = knownJobs([byNameRecord]);
		expect(knownAs(first, onlyName)).toEqual({ possible: byNameRecord });
		expect(knownAs(second, onlyName)).toBeUndefined();
		expect(knownAs({ ...first, company: '' }, onlyName)).toBeUndefined();
	});

	it('finds the best other application with the same title and company, never the record itself', () => {
		const one = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0041',
			'Frontend Developer',
			'Nordlicht GmbH',
			{ createdAt: '2026-12-01T10:00:00.000Z' }
		);
		const two = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0042',
			'Frontend Developer (m/w/d)',
			'Nordlicht SE',
			{ createdAt: '2026-12-05T10:00:00.000Z', status: 'applied', appliedAt: '2026-12-06' }
		);
		const three = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0043',
			'Frontend Developer',
			'Nordlicht',
			{ createdAt: '2026-12-10T10:00:00.000Z' }
		);
		const unstated = withNames(
			'0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0044',
			'Frontend Developer',
			'Not stated'
		);

		expect(sameJobElsewhere(one, [one])).toBeUndefined();
		expect(sameJobElsewhere(unstated, [one, unstated])).toBeUndefined();
		expect(sameJobElsewhere(one, [one, two, three])?.id).toBe(two.id);
		expect(sameJobElsewhere(two, [one, two, three])?.id).toBe(three.id);
	});
});

describe('the comparison', () => {
	const batch = withTexts(list(), [{ id: first.id, text: 'x'.repeat(MATCH_TEXT_MAX + 1) }]);

	it('takes the next 25 without a rating, leaving out tried and known jobs', () => {
		const many = Array.from({ length: 30 }, (_, index) => ({
			...batch[0],
			id: `jobicy-${index}`,
			url: `https://jobs.example/job-${index}`
		}));
		const rated = { ...many[0], rating: { fit: 'good' as const, reason: 'Yes.' } };
		const next = nextToCompare([rated, ...many.slice(1)]);
		expect([next.length, next[0].id, next.at(-1)?.id]).toEqual([25, 'jobicy-1', 'jobicy-25']);
		expect(nextToCompare(many, new Set(['jobicy-0']))[0].id).toBe('jobicy-1');

		const known = new Map([[linkKey('https://jobs.example/job-1?utm_source=api'), record]]);
		const withoutKnown = nextToCompare([rated, ...many.slice(1)], new Set(), known);
		expect([withoutKnown.length, withoutKnown[0].id, withoutKnown.at(-1)?.id]).toEqual([
			25,
			'jobicy-2',
			'jobicy-26'
		]);
		expect(withoutKnown.map(({ id }) => id)).not.toContain('jobicy-1');

		const possibleOnly = knownJobs([
			{
				...record,
				url: 'https://company.example/careers/frontend',
				analysis: {
					...record.analysis,
					role: { ...record.analysis.role, title: first.title },
					company: { ...record.analysis.company, name: first.company }
				}
			}
		]);
		expect(nextToCompare(list(), new Set(), possibleOnly.byLink).map(({ id }) => id)).toContain(
			first.id
		);
	});
	it('gets a shortened text and no board id, and skips a job without a text', () => {
		const [match] = toMatch(batch);
		expect(match).toEqual({
			id: 'job-1',
			title: first.title,
			company: first.company,
			place: first.place,
			remote: first.remote,
			hours: first.hours,
			text: 'x'.repeat(MATCH_TEXT_MAX)
		});
		expect(ids(toMatch(list()))).toEqual(['job-2', 'job-3']);
	});
	it('takes the first rating of each job and ignores ids it did not give out', () => {
		const rate = (id: string, reason: string) => ({ id, fit: 'good' as const, reason });
		const rated = withRatings([...batch, { ...first, id: 'jobicy-99', isNew: false }], batch, [
			rate('job-2', 'First.'),
			rate('job-2', 'Second.'),
			rate('job-9', 'x'),
			rate(first.id, 'x')
		]);
		expect(rated.map(({ rating }) => rating?.reason)).toEqual([
			undefined,
			'First.',
			undefined,
			undefined
		]);
	});
});

it('gives no rating to a job that was not sent, whatever the AI returns', () => {
	const [rated] = withRatings(list(), list(), [{ id: 'job-1', fit: 'good', reason: 'Made up.' }]);
	expect(rated).toEqual({ ...first, isNew: false });
});

it('fills in New posting with what the text may leave out', () => {
	expect(postingText(second)).toBe(`Web Engineer\nKiosk Labs\nGermany\n\n${second.text}`);
	expect(postingText({ ...third, text: undefined })).toBe('SAP Consultant\nHafen Digital GmbH');
});
