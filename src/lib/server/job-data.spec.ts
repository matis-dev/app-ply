import { parseHTML } from 'linkedom';
import { describe, expect, it } from 'vitest';
import { findJob, missingFacts, type JobData } from './job-data';

const doc = (...scripts: string[]) =>
	parseHTML(
		`<!doctype html><html><head>${scripts
			.map((body) => `<script type="application/ld+json">${body}</script>`)
			.join('')}</head><body></body></html>`
	).document;

const json = (data: unknown) => JSON.stringify(data);
const base = (extra: Record<string, unknown> = {}) => ({
	'@type': 'JobPosting',
	title: 'Senior Engineer',
	hiringOrganization: { '@type': 'Organization', name: 'Acme GmbH' },
	description: '<p>Build things.</p>',
	...extra
});

describe('findJob', () => {
	it('finds a JobPosting standing alone, in a list, or inside @graph', () => {
		const standalone = findJob(doc(json(base())));
		expect(standalone).toEqual({
			title: 'Senior Engineer',
			company: 'Acme GmbH',
			place: '',
			description: '<p>Build things.</p>',
			salary: undefined,
			closes: undefined
		});

		const inList = findJob(doc(json([{ '@type': 'WebSite' }, base()])));
		expect(inList?.title).toBe('Senior Engineer');

		const inGraph = findJob(
			doc(
				json({ '@context': 'https://schema.org', '@graph': [{ '@type': 'Organization' }, base()] })
			)
		);
		expect(inGraph?.company).toBe('Acme GmbH');
	});

	it('accepts a list of types, a schema.org URL type, and uppercase script type', () => {
		expect(findJob(doc(json(base({ '@type': ['Thing', 'JobPosting'] }))))?.title).toBe(
			'Senior Engineer'
		);
		expect(findJob(doc(json(base({ '@type': 'https://schema.org/JobPosting' }))))?.title).toBe(
			'Senior Engineer'
		);
		expect(findJob(doc(json(base({ '@type': 'http://schema.org/JobPosting' }))))?.title).toBe(
			'Senior Engineer'
		);
		const upper = parseHTML(
			`<html><head><script type="APPLICATION/LD+JSON">${json(base())}</script></head><body></body></html>`
		).document;
		expect(findJob(upper)?.title).toBe('Senior Engineer');
	});

	it('ignores broken JSON, non-posting types, non-object roots, and nested @graph', () => {
		expect(findJob(doc('{broken', json(base())))?.title).toBe('Senior Engineer');
		expect(findJob(doc(json({ '@type': 'Organization', name: 'Acme' })))).toBeUndefined();
		expect(findJob(doc(json(null)))).toBeUndefined();
		expect(findJob(doc(json(42)))).toBeUndefined();
		expect(findJob(doc(json('text')))).toBeUndefined();
		// No recursion beyond a top-level list and `@graph`.
		expect(findJob(doc(json({ '@graph': [{ '@graph': [base()] }] })))).toBeUndefined();
		// Prototype-polluting keys in untrusted JSON do not affect Object.prototype.
		const polluted =
			'{"@type":"JobPosting","description":"<p>Hi</p>","__proto__":{"polluted":true}}';
		expect(findJob(doc(polluted))?.description).toBe('<p>Hi</p>');
		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
	});

	it('returns undefined when there are several postings or no description', () => {
		expect(findJob(doc(json([base(), base({ title: 'Other' })])))).toBeUndefined();
		expect(findJob(doc(json(base()), json(base({ title: 'Second' }))))).toBeUndefined();
		expect(findJob(doc(json(base({ description: undefined }))))).toBeUndefined();
		expect(findJob(doc(json(base({ description: '   ' }))))).toBeUndefined();
		expect(findJob(doc(json(base({ description: null }))))).toBeUndefined();
	});

	it('reads company as text or object, and treats wrong types as missing', () => {
		expect(findJob(doc(json(base({ hiringOrganization: 'Plain Co' }))))?.company).toBe('Plain Co');
		expect(findJob(doc(json(base({ hiringOrganization: null, title: 123 }))))).toMatchObject({
			title: '',
			company: ''
		});
		const long = 'A'.repeat(400);
		const parsed = findJob(doc(json(base({ title: long, hiringOrganization: long }))));
		expect(parsed?.title).toHaveLength(300);
		expect(parsed?.company).toHaveLength(300);
	});

	it('reads places from single or repeated locations, addresses, regions, and TELECOMMUTE', () => {
		const single = findJob(
			doc(
				json(
					base({
						jobLocation: {
							address: {
								addressLocality: 'Berlin',
								addressRegion: 'BE',
								addressCountry: { name: 'Germany' }
							}
						}
					})
				)
			)
		);
		expect(single?.place).toBe('Berlin, Germany');

		const fallbackAndText = findJob(
			doc(
				json(
					base({
						jobLocation: [
							{
								address: { addressLocality: null, addressRegion: 'Bavaria', addressCountry: 'DE' }
							},
							{ address: 'Hamburg, Germany' },
							{ address: 'Hamburg, Germany' },
							{ address: null },
							null
						],
						jobLocationType: 'TELECOMMUTE'
					})
				)
			)
		);
		expect(fallbackAndText?.place).toBe('Bavaria, DE; Hamburg, Germany; Remote');

		const capped = findJob(
			doc(
				json(
					base({
						jobLocation: [
							{ address: 'Berlin' },
							{ address: 'Munich' },
							{ address: 'Hamburg' },
							{ address: 'Cologne' }
						]
					})
				)
			)
		);
		expect(capped?.place).toBe('Berlin; Munich; Hamburg; …');

		const remoteTwice = findJob(
			doc(
				json(
					base({
						jobLocation: { address: 'Remote' },
						jobLocationType: 'TELECOMMUTE'
					})
				)
			)
		);
		expect(remoteTwice?.place).toBe('Remote');
	});

	it('reads salary ranges, single values, formatted numeric strings, currencies, and periods', () => {
		const range = findJob(
			doc(
				json(
					base({
						baseSalary: {
							currency: 'EUR',
							value: { minValue: 100000, maxValue: 120000, unitText: 'YEAR' }
						}
					})
				)
			)
		);
		expect(range?.salary).toEqual({
			text: '100000–120000 EUR per year',
			amounts: [100000, 120000]
		});

		expect(
			findJob(doc(json(base({ baseSalary: { currency: 'EUR', value: 80000 } }))))?.salary
		).toEqual({ text: '80000 EUR', amounts: [80000] });

		expect(
			findJob(
				doc(
					json(
						base({
							baseSalary: { currency: 'USD', value: { value: '65.000', unitText: 'year' } }
						})
					)
				)
			)?.salary
		).toEqual({ text: '65000 USD per year', amounts: [65000] });

		expect(
			findJob(
				doc(
					json(
						base({
							baseSalary: {
								currency: 'EUR',
								value: { minValue: '65,000.50', maxValue: '75.000,50', unitText: 'MONTH' }
							}
						})
					)
				)
			)?.salary
		).toEqual({ text: '65000.5–75000.5 EUR per month', amounts: [65000.5, 75000.5] });

		expect(
			findJob(
				doc(
					json(
						base({
							baseSalary: { value: { value: '65000.00', unitText: 'HOUR' } }
						})
					)
				)
			)?.salary
		).toEqual({ text: '65000 per hour', amounts: [65000] });

		// Unknown currency, unknown period, and prototype-property period are omitted.
		expect(
			findJob(
				doc(
					json(
						base({
							baseSalary: {
								currency: '€',
								value: { minValue: '100000', maxValue: '100000', unitText: 'toString' }
							}
						})
					)
				)
			)?.salary
		).toEqual({ text: '100000', amounts: [100000] });
	});

	it('keeps "from" and "up to" when only one end of a salary range is stated', () => {
		const salary = (value: Record<string, unknown>) =>
			findJob(doc(json(base({ baseSalary: { currency: 'EUR', value } }))))?.salary;
		expect(salary({ minValue: 50000, unitText: 'YEAR' })).toEqual({
			text: 'from 50000 EUR per year',
			amounts: [50000]
		});
		expect(salary({ maxValue: 90000, unitText: 'YEAR' })).toEqual({
			text: 'up to 90000 EUR per year',
			amounts: [90000]
		});
		expect(salary({ minValue: 0, maxValue: 90000 })).toEqual({
			text: 'up to 90000 EUR',
			amounts: [90000]
		});
	});

	it('omits invalid, zero, negative, or non-numeric salaries', () => {
		for (const baseSalary of [
			null,
			'65000',
			{ currency: 'EUR', value: 0 },
			{ currency: 'EUR', value: -100 },
			{ currency: 'EUR', value: 'not-a-number' },
			{ currency: 'EUR', value: { minValue: 0, maxValue: null } },
			{ currency: 'EUR', value: { value: null } }
		]) {
			expect(findJob(doc(json(base({ baseSalary }))))?.salary).toBeUndefined();
		}
	});

	it('reads a valid closing date as written and rejects impossible dates', () => {
		expect(findJob(doc(json(base({ validThrough: '2027-01-15T23:30:00+05:00' }))))?.closes).toBe(
			'2027-01-15'
		);
		expect(findJob(doc(json(base({ validThrough: '2026-02-30' }))))?.closes).toBeUndefined();
		expect(findJob(doc(json(base({ validThrough: 'soon' }))))?.closes).toBeUndefined();
		expect(findJob(doc(json(base({ validThrough: null }))))?.closes).toBeUndefined();
	});
});

describe('missingFacts', () => {
	const job = (extra: Partial<JobData> = {}): JobData => ({
		title: 'Engineer',
		company: 'Acme',
		place: 'Berlin',
		description: 'desc',
		...extra
	});

	it('detects salary amounts with and without thousands separators, and rejects partial matches', () => {
		const single = job({ salary: { text: '65000 EUR per year', amounts: [65000] } });
		for (const text of [
			'Pay is 65000 EUR',
			'Pay is 65,000 EUR',
			'Pay is 65.000 EUR',
			'Pay is 65 000 EUR',
			'Pay is 65.000,00 EUR'
		]) {
			expect(missingFacts(single, text)).toEqual([]);
		}
		for (const text of ['No pay stated', 'Pay is 165000 EUR', 'Budget is 650000 EUR']) {
			expect(missingFacts(single, text)).toEqual(['Salary: 65000 EUR per year']);
		}

		const range = job({
			salary: { text: '100000–120000 EUR per year', amounts: [100000, 120000] }
		});
		expect(missingFacts(range, 'Between 100.000 and 120.000 EUR')).toEqual([]);
		expect(missingFacts(range, 'Starting at 100.000 EUR')).toEqual([
			'Salary: 100000–120000 EUR per year'
		]);

		const decimal = job({ salary: { text: '1250.5 EUR per week', amounts: [1250.5] } });
		expect(missingFacts(decimal, 'Rate: 1,250.50 EUR')).toEqual([]);
		expect(missingFacts(decimal, 'Rate: 1,250 EUR')).toEqual(['Salary: 1250.5 EUR per week']);

		// Amounts below 1000 are always added because small numbers appear for unrelated reasons.
		const hourly = job({ salary: { text: '45 EUR per hour', amounts: [45] } });
		expect(missingFacts(hourly, 'We offer 45 days and 45 EUR per hour')).toEqual([
			'Salary: 45 EUR per hour'
		]);
	});

	it('detects each supported closing date format and ignores dates without a year', () => {
		const withDate = job({ closes: '2027-01-15' });
		for (const text of [
			'Apply until 2027-01-15.',
			'Bewerbungsfrist: 15.01.2027',
			'Frist: 15.1.2027',
			'Closes 15/01/2027',
			'Deadline: 01/15/2027',
			'Bis zum 15. Januar 2027',
			'Until 15 January 2027',
			'Closes January 15, 2027'
		]) {
			expect(missingFacts(withDate, text)).toEqual([]);
		}

		for (const text of [
			'Apply by 15. Januar.',
			'Apply by January 15.',
			'Apply by 15/01.',
			'Apply until 2027-01-16.',
			'Apply until 2026-01-15.'
		]) {
			expect(missingFacts(withDate, text)).toEqual(['Closing date: 2027-01-15']);
		}
	});
});
