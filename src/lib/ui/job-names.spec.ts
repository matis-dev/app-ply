import { describe, expect, it } from 'vitest';
import { companyJob, greenhouseJob, jobs } from '../../../tests/samples.ts';
import { openCount, placeOf, siteOf, sourceOf } from './job-names';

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
