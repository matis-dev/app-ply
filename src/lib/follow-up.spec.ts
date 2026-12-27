import { describe, expect, it } from 'vitest';
import { outcomeTypes } from './schemas';
import { dueFirst, followUp, inDays } from './follow-up';

describe('inDays', () => {
	it.each([
		['2026-12-21', '2027-01-04'],
		['2027-03-20', '2027-04-03'], // Summer time starts between them.
		['2028-02-20', '2028-03-05'], // Leap year.
		['9999-12-31', '9999-12-31']
	])('counts 14 calendar days from %s to %s', (from, expected) => {
		expect(inDays(from)).toBe(expected);
	});
});

describe('followUp', () => {
	const waiting = { appliedAt: '2026-12-21' };

	it('is due on the day and after it, not the day before', () => {
		expect(followUp(waiting, '2027-01-03')).toEqual({ day: '2027-01-04', due: false });
		expect(followUp(waiting, '2027-01-04')).toEqual({ day: '2027-01-04', due: true });
		expect(followUp(waiting, '2027-01-05')).toEqual({ day: '2027-01-04', due: true });
	});
	it('uses today by default', () => {
		expect(followUp({ appliedAt: '2020-01-01' })).toEqual({ day: '2020-01-15', due: true });
		expect(followUp({ appliedAt: '9999-12-31' })).toEqual({ day: '9999-12-31', due: false });
	});
	it('prefers a changed day over 14 days after applying', () => {
		const changed = { appliedAt: '2026-12-21', followUpOn: '2027-01-10' };
		expect(followUp(changed, '2027-01-09')).toEqual({ day: '2027-01-10', due: false });
		expect(followUp(changed, '2027-01-10')).toEqual({ day: '2027-01-10', due: true });
	});
	it('is never due when cleared', () => {
		expect(followUp({ appliedAt: '2026-12-21', followUpOn: null }, '2099-01-01')).toEqual({
			due: false
		});
	});
	it('returns nothing when not applied', () => {
		expect(followUp({}, '2027-01-04')).toBeUndefined();
	});
	it.each(outcomeTypes)('returns nothing once %s is recorded', (type) => {
		expect(
			followUp({ ...waiting, outcomes: [{ type, date: '2026-12-22' }] }, '2027-01-04')
		).toBeUndefined();
	});
	it('still waits when the outcomes list is empty', () => {
		expect(followUp({ ...waiting, outcomes: [] }, '2027-01-04')).toEqual({
			day: '2027-01-04',
			due: true
		});
	});
});

describe('dueFirst', () => {
	const item = (id: string, appliedAt?: string, followUpOn?: string | null) => ({
		id,
		appliedAt,
		followUpOn
	});

	it('leaves the order unchanged when nothing is due, without mutating the input', () => {
		const list = [item('newest', '2026-12-25'), item('older', '2026-12-21'), item('open')];
		const snapshot = [...list];
		const sorted = dueFirst(list, '2027-01-03');
		expect(sorted.map(({ id }) => id)).toEqual(['newest', 'older', 'open']);
		expect(sorted).not.toBe(list);
		expect(list).toEqual(snapshot);
	});
	it('moves due applications to the top while keeping their relative order', () => {
		const list = [
			item('newest-waiting', '2026-12-25'),
			item('due-newer', '2026-12-21'),
			item('cleared', '2026-12-01', null),
			item('due-older', '2026-12-10'),
			item('not-applied')
		];
		const sorted = dueFirst(list, '2027-01-04');
		expect(sorted.map(({ id }) => id)).toEqual([
			'due-newer',
			'due-older',
			'newest-waiting',
			'cleared',
			'not-applied'
		]);
		expect(list.map(({ id }) => id)).toEqual([
			'newest-waiting',
			'due-newer',
			'cleared',
			'due-older',
			'not-applied'
		]);
	});
	it('uses today by default', () => {
		const list = [item('future', '9999-12-31'), item('past', '2020-01-01')];
		expect(dueFirst(list).map(({ id }) => id)).toEqual(['past', 'future']);
	});
});
