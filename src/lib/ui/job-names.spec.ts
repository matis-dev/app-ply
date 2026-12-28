import { describe, expect, it } from 'vitest';
import { companyJob, jobs } from '../../../tests/samples.ts';
import { placeOf, sourceOf } from './job-names';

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

describe('the source of a job', () => {
	it('names the board for board jobs and the company page for followed companies', () => {
		expect(sourceOf(jobs[0])).toBe('Bundesagentur für Arbeit');
		expect(sourceOf(companyJob)).toBe("n8n's job page");
	});
});
