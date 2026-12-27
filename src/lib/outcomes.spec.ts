import { describe, expect, it } from 'vitest';
import { addOutcome, currentOutcome, isClosing, removeOutcome } from './outcomes';
import type { Outcome } from './schemas';

const interview = (date: string): Outcome => ({ type: 'interview', date });
const offer = (date: string): Outcome => ({ type: 'offer', date });
const rejected = (date: string): Outcome => ({ type: 'rejected', date });
const withdrawn = (date: string): Outcome => ({ type: 'withdrawn', date });

describe('outcomes', () => {
	it('gives nothing when there is no list or an empty one', () => {
		expect(currentOutcome()).toBeUndefined();
		expect(currentOutcome([])).toBeUndefined();
	});
	it('knows which outcomes close an application', () => {
		expect(isClosing('interview')).toBe(false);
		expect(isClosing('offer')).toBe(false);
		expect(isClosing('rejected')).toBe(true);
		expect(isClosing('withdrawn')).toBe(true);
	});
	it('puts a rejection or withdrawal today at the end, even before a future interview', () => {
		const planned = addOutcome(undefined, interview('2027-01-10'));
		const ended = addOutcome(planned, rejected('2026-12-21'));
		expect(ended).toEqual([interview('2027-01-10'), rejected('2026-12-21')]);
		expect(currentOutcome(ended)).toEqual(rejected('2026-12-21'));

		const pulled = addOutcome(planned, withdrawn('2026-12-21'));
		expect(pulled).toEqual([interview('2027-01-10'), withdrawn('2026-12-21')]);
		expect(currentOutcome(pulled)).toEqual(withdrawn('2026-12-21'));
	});
	it('places a forgotten interview or offer before a later rejection', () => {
		const list = addOutcome([rejected('2026-12-21')], interview('2026-12-18'));
		expect(list).toEqual([interview('2026-12-18'), rejected('2026-12-21')]);
		expect(currentOutcome(list)).toEqual(rejected('2026-12-21'));

		const withOffer = addOutcome(list, offer('2026-12-20'));
		expect(withOffer).toEqual([
			interview('2026-12-18'),
			offer('2026-12-20'),
			rejected('2026-12-21')
		]);
		expect(currentOutcome(withOffer)).toEqual(rejected('2026-12-21'));
	});
	it('lets an interview or offer after a rejection count again', () => {
		const reopened = addOutcome([rejected('2026-12-21')], interview('2026-12-22'));
		expect(reopened).toEqual([rejected('2026-12-21'), interview('2026-12-22')]);
		expect(currentOutcome(reopened)).toEqual(interview('2026-12-22'));

		const sameDayOffer = addOutcome(reopened, offer('2026-12-22'));
		expect(sameDayOffer).toEqual([
			rejected('2026-12-21'),
			interview('2026-12-22'),
			offer('2026-12-22')
		]);
		expect(currentOutcome(sameDayOffer)).toEqual(offer('2026-12-22'));
	});
	it('counts an interview or offer after a rejection although a planned interview is later', () => {
		const ended = [interview('2027-01-10'), rejected('2026-12-21')];
		expect(addOutcome(ended, offer('2026-12-27'))).toEqual([...ended, offer('2026-12-27')]);

		const invited = addOutcome(ended, interview('2027-01-05'));
		expect(invited).toEqual([...ended, interview('2027-01-05')]);
		expect(addOutcome(invited, offer('2027-01-02'))).toEqual([
			...ended,
			offer('2027-01-02'),
			interview('2027-01-05')
		]);
	});
	it('places a forgotten interview before a later rejection, also next to a planned one', () => {
		const ended = [interview('2027-01-10'), rejected('2026-12-21')];
		const list = addOutcome(ended, interview('2026-12-18'));
		expect(list).toEqual([interview('2026-12-18'), ...ended]);
		expect(currentOutcome(list)).toEqual(rejected('2026-12-21'));
	});
	it('keeps two interviews in the order of their days', () => {
		const first = addOutcome([interview('2027-01-15')], interview('2027-01-10'));
		expect(first).toEqual([interview('2027-01-10'), interview('2027-01-15')]);
		expect(currentOutcome(first)).toEqual(interview('2027-01-15'));

		const second = addOutcome(first, interview('2027-01-20'));
		expect(second).toEqual([
			interview('2027-01-10'),
			interview('2027-01-15'),
			interview('2027-01-20')
		]);
	});
	it('keeps the same outcome on the same day once', () => {
		const list = [interview('2027-01-10')];
		expect(addOutcome(list, interview('2027-01-10'))).toEqual(list);
		expect(addOutcome(list, offer('2027-01-10'))).toEqual([
			interview('2027-01-10'),
			offer('2027-01-10')
		]);
	});
	it('removes the last, a middle, the only, and an unknown entry', () => {
		const three = [interview('2026-12-18'), offer('2026-12-20'), rejected('2026-12-21')];
		expect(removeOutcome(three, rejected('2026-12-21'))).toEqual([
			interview('2026-12-18'),
			offer('2026-12-20')
		]);
		expect(removeOutcome(three, offer('2026-12-20'))).toEqual([
			interview('2026-12-18'),
			rejected('2026-12-21')
		]);
		expect(removeOutcome([interview('2026-12-18')], interview('2026-12-18'))).toEqual([]);
		expect(removeOutcome(three, withdrawn('2026-12-21'))).toEqual(three);
		expect(removeOutcome(undefined, interview('2026-12-18'))).toEqual([]);
	});
});
