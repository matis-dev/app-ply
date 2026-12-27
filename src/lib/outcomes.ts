import type { Outcome, OutcomeType } from './schemas';

const same = (a: Outcome, b: Outcome) => a.type === b.type && a.date === b.date;

/** Whether this outcome ends the application, unless a newer open outcome is added after it. */
export const isClosing = (type: OutcomeType) => type === 'rejected' || type === 'withdrawn';

/** The outcome that counts now: the last entry in the list, or nothing while waiting. */
export const currentOutcome = (outcomes?: Outcome[]): Outcome | undefined => outcomes?.at(-1);

/**
 * Adds an outcome to the list, keeping an existing `(type, date)` once.
 * A rejection or withdrawal always goes to the end, because it can happen before a planned
 * interview. An interview or offer goes before the first entry with a later day, so a forgotten
 * interview does not overwrite a later rejection. One after a rejection opens the application
 * again, so it stays behind it, whatever was planned before.
 */
export function addOutcome(list: Outcome[] = [], entry: Outcome): Outcome[] {
	if (list.some((existing) => same(existing, entry))) return list;
	if (isClosing(entry.type)) return [...list, entry];
	const ended = list.findLastIndex(({ type, date }) => isClosing(type) && date <= entry.date);
	const before = list.findIndex(({ date }, index) => index > ended && date > entry.date);
	return before < 0 ? [...list, entry] : list.toSpliced(before, 0, entry);
}

/** Removes the entry with the same type and day, leaving the order of the rest intact. */
export const removeOutcome = (list: Outcome[] = [], entry: Outcome): Outcome[] =>
	list.filter((existing) => !same(existing, entry));
