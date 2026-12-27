import { today } from './format';
import type { ApplicationRecord } from './schemas';

const FOLLOW_UP_DAYS = 14;
const MAX_DAY = '9999-12-31';

type FollowUpTarget = Pick<ApplicationRecord, 'appliedAt' | 'followUpOn' | 'outcomes'>;

export type FollowUp = { day?: string; due: boolean };

/** Calendar day 14 days later, calculated in UTC so summer time cannot shift it. */
export function inDays(day: string): string {
	const next = new Date(`${day}T00:00:00Z`);
	next.setUTCDate(next.getUTCDate() + FOLLOW_UP_DAYS);
	// A backup may hold 9999-12-31; year 10000 would make formatDay throw and break the page.
	return next.getUTCFullYear() > 9999 ? MAX_DAY : next.toISOString().slice(0, 10);
}

/**
 * When to ask a silent company again, and whether that day has arrived.
 * Nothing unless the application is applied and waiting (no outcome recorded).
 * `day` is missing when the owner cleared it.
 */
export function followUp(record: FollowUpTarget, now = today()): FollowUp | undefined {
	if (!record.appliedAt || record.outcomes?.length) return undefined;
	const day = record.followUpOn === undefined ? inDays(record.appliedAt) : record.followUpOn;
	return day ? { day, due: day <= now } : { due: false };
}

/** Due applications first, otherwise keeping the given order. Does not mutate the input. */
export function dueFirst<T extends FollowUpTarget>(records: readonly T[], now = today()): T[] {
	const rank = (record: T) => (followUp(record, now)?.due ? 0 : 1);
	return records.toSorted((a, b) => rank(a) - rank(b));
}
