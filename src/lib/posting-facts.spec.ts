import { describe, expect, it } from 'vitest';
import { analysis } from '../../tests/samples.ts';
import { today } from './format';
import { askedItems, closingDay, statedFacts } from './posting-facts';

const facts = analysis.postingFacts!;
const none = { salary: undefined, closes: undefined, contact: undefined, reference: undefined };
const closing = (closes: string) => ({ postingFacts: { ...facts, closes } });

describe('statedFacts', () => {
	it('gives the facts as the posting states them', () => {
		expect(statedFacts(analysis)).toEqual(facts);
	});
	it('gives nothing for an analysis saved before there were any', () => {
		expect(statedFacts({})).toStrictEqual(none);
	});
	it.each(['', ' \n', 'Not stated', 'not stated.'])('leaves out a fact that is only %j', (text) => {
		const postingFacts = { salary: text, closes: text, contact: text, reference: text };
		expect(statedFacts({ postingFacts })).toStrictEqual(none);
	});
	it('keeps one missing fact from hiding the others', () => {
		const salary = 'Not stated in euros';
		expect(statedFacts({ postingFacts: { ...facts, salary, contact: '' } })).toEqual({
			...facts,
			salary,
			contact: undefined
		});
	});
});

describe('closingDay', () => {
	it.each([
		['2027-01-14', true],
		['2027-01-15', false],
		['2027-01-16', false]
	])('on 2027-01-15, says whether %s has passed', (day, passed) => {
		expect(closingDay(closing(day), '2027-01-15')).toEqual({ day, passed });
	});
	it('counts from today', () => {
		expect(closingDay(closing(today()))?.passed).toBe(false);
		expect(closingDay(closing('2020-01-01'))?.passed).toBe(true);
	});
	it.each([
		'as soon as possible',
		'15.01.2027',
		'15. Januar',
		'2026-02-30',
		'<b>2027-01-15</b>',
		''
	])('does not take %j for a day', (text) => expect(closingDay(closing(text))).toBeUndefined());
	it('knows no day without facts', () => {
		expect(closingDay({})).toBeUndefined();
	});
});

describe('askedItems', () => {
	it('returns what the posting asks for', () => {
		expect(askedItems(analysis)).toEqual(analysis.asksFor);
	});
	it('returns nothing when absent or empty', () => {
		expect(askedItems({})).toEqual([]);
		expect(askedItems({ asksFor: [] })).toEqual([]);
	});
	it('drops blank entries and "Not stated", keeping real items', () => {
		const real = 'Not stated in posting: portfolio';
		expect(
			askedItems({ asksFor: ['', ' \n', 'Not stated', 'not stated.', real, 'Salary expectation'] })
		).toEqual([real, 'Salary expectation']);
	});
});
