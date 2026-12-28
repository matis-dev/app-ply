import { z } from 'zod';
import { today } from './format';
import type { Analysis } from './schemas';

type Analysed = Pick<Analysis, 'postingFacts'>;

/** Other fields of an analysis say "Not stated", so the AI may write it here too. */
export const stated = (text = '') => (/^(not stated\.?)?$/i.test(text.trim()) ? undefined : text);

/** What the posting says about each fact. One that it does not state is undefined. */
export const statedFacts = ({ postingFacts }: Analysed) => ({
	salary: stated(postingFacts?.salary),
	closes: stated(postingFacts?.closes),
	contact: stated(postingFacts?.contact),
	reference: stated(postingFacts?.reference)
});

/** The last day to apply, if the posting names a full date. Only such a day can be formatted. */
export function closingDay({ postingFacts }: Analysed, now = today()) {
	const day = z.iso.date().safeParse(postingFacts?.closes).data;
	return day ? { day, passed: day < now } : undefined;
}

/** What the posting asks the applicant to include. Empty entries and "Not stated" are dropped. */
export const askedItems = ({ asksFor }: Pick<Analysis, 'asksFor'>) =>
	(asksFor ?? []).filter((item) => stated(item) !== undefined);
