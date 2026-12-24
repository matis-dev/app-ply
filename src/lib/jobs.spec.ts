import { describe, expect, it } from 'vitest';
import { criteria, jobs } from '../../tests/samples.ts';
import {
	arrange,
	inOtherLanguage,
	languageOf,
	merge,
	nextToCompare,
	postingText,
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

describe('the comparison', () => {
	const batch = withTexts(list(), [{ id: first.id, text: 'x'.repeat(MATCH_TEXT_MAX + 1) }]);

	it('takes the next 25 without a rating', () => {
		const many = Array.from({ length: 30 }, (_, index) => ({ ...batch[0], id: `jobicy-${index}` }));
		const rated = { ...many[0], rating: { fit: 'good' as const, reason: 'Yes.' } };
		const next = nextToCompare([rated, ...many.slice(1)]);
		expect([next.length, next[0].id, next.at(-1)?.id]).toEqual([25, 'jobicy-1', 'jobicy-25']);
		expect(nextToCompare(many, new Set(['jobicy-0']))[0].id).toBe('jobicy-1');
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
