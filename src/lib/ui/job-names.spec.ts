import { describe, expect, it } from 'vitest';
import { companyJob, greenhouseJob, jobs } from '../../../tests/samples.ts';
import type { JobSearch } from '../schemas';
import { followedCount, gapsIn, openCount, placeOf, sentTo, siteOf, sourceOf } from './job-names';

describe('the place of a job', () => {
	const [job] = jobs;

	it('is the one the board gives', () => {
		expect(placeOf({ ...job, place: 'Berlin', remote: 'full' })).toBe('Berlin');
	});

	it('says so when a remote job names no country, and stays empty for any other job', () => {
		expect(placeOf({ ...job, place: '', remote: 'full' })).toBe('Open to every country');
		expect(placeOf({ ...job, place: '', remote: 'none' })).toBe('');
	});
});

it.each([
	[0, 'No jobs open now.'],
	[1, '1 job open now'],
	[12, '12 jobs open now']
])('says how many jobs are open: %i', (count, text) => {
	expect(openCount(count)).toBe(text);
});

describe('what a source got', () => {
	const search: JobSearch = {
		titles: ['Frontend Developer', 'Web Engineer'],
		place: { name: 'Berlin', radius: 25 },
		remoteGermany: false,
		remoteEurope: false,
		hours: 'any',
		noAgencies: false
	};
	const titles = 'Frontend Developer, Web Engineer';

	it('names only the filters that are set for the German board', () => {
		expect(sentTo('arbeitsagentur', search, 28)).toEqual([titles, 'Berlin, 25 km', 'Last 28 days']);
		const all = { ...search, remoteGermany: true, hours: 'part', noAgencies: true } as const;
		expect(sentTo('arbeitsagentur', all, 14)).toEqual([
			titles,
			'Berlin, 25 km',
			'All of Germany',
			'Part-time',
			'No temp or recruitment agencies',
			'Last 14 days'
		]);
		expect(sentTo('arbeitsagentur', { ...all, place: undefined }, 28)).not.toContain(
			'Berlin, 25 km'
		);
	});
	it.each(['himalayas', 'jobicy'] as const)(
		'never says that %s got the place, the hours, or the choice about agencies',
		(board) => {
			const all = { ...search, remoteEurope: true, hours: 'full', noAgencies: true } as const;
			expect(sentTo(board, all, 28)).toEqual([titles, 'Open to Germany']);
		}
	);
	it('says how many followed companies are asked', () => {
		expect([followedCount(1), followedCount(12)]).toEqual([
			'1 company you follow',
			'12 companies you follow'
		]);
	});
	it('names boards and companies without a full answer, and says nothing when there is no gap', () => {
		expect(gapsIn({ missing: [] })).toEqual([]);
		expect(gapsIn({ missing: [], followed: { missing: [], received: 3 } })).toEqual([]);
		expect(
			gapsIn({ missing: ['himalayas', 'jobicy'], followed: { missing: ['n8n'], received: 0 } })
		).toEqual([
			'No complete answer from Himalayas, Jobicy. Jobs from there may be missing.',
			'No answer from n8n. Jobs from there may be missing.'
		]);
	});
});

describe('the source of a job', () => {
	it('names the board for board jobs and the company page for followed companies', () => {
		expect(sourceOf(jobs[0])).toBe('Bundesagentur für Arbeit');
		expect(sourceOf(companyJob)).toBe("n8n's job page");
		expect(sourceOf(greenhouseJob)).toBe("N26's job page");
	});
});

describe('the site of a job', () => {
	it('returns the ASCII host for followed jobs, punycode for non-ASCII hosts, and empty for boards', () => {
		expect(siteOf(greenhouseJob)).toBe('n26.com');
		expect(siteOf(companyJob)).toBe('jobs.ashbyhq.com');
		expect(siteOf({ ...greenhouseJob, url: 'https://münchen.example/job/1' })).toBe(
			'xn--mnchen-3ya.example'
		);
		expect(siteOf({ ...greenhouseJob, url: 'not a url' })).toBe('');
		expect(siteOf(jobs[0])).toBe('');
	});
});
