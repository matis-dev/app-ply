import type { CvContent, CvFacts, LetterText } from '../schemas';

export type UnknownNumber = {
	before: string;
	number: string;
	after: string;
	inPosting: boolean;
};

const CONTEXT_WORDS = 4;
// A posting can hold one endless word, so no part of a pattern may read the same run twice over.
const TOKEN =
	/(?<![\p{L}\d])(?:(?=\d*\p{L})(?=\p{L}*\d)[\p{L}\d]+|[1-9]\d{0,2}(?:[ \u00A0\u202F]\d{3})+(?:[.,]\d+)?|\d+(?:[.,']\d+)*)(?![\p{L}\d])/gu;
const LETTER = /\p{L}/u;
const DATE = /^(?:(?:0?[1-9]|[12]\d|3[01])\.)?(?:0?[1-9]|1[0-2])\.\d{4}$/;
const THOUSANDS = /^[1-9]\d{0,2}([.,' \u00A0\u202F])\d{3}(?:\1\d{3})*(?:(?!\1)([.,])\d+)?$/;
const PLAIN_OR_DECIMAL = /^\d+(?:[.,]\d+)?$/;

function normalizeDecimal(raw: string): string {
	const [whole, fraction] = raw.split('.');
	const integer = whole.replace(/^0+(?=\d)/, '');
	const trimmed = fraction?.replace(/(?<!0)0+$/, '');
	return trimmed ? `${integer}.${trimmed}` : integer;
}

function keysOf(token: string): string[] {
	if (LETTER.test(token)) return [token.toLowerCase()];
	if (DATE.test(token)) return token.split('.').map(normalizeDecimal);
	const thousands = THOUSANDS.exec(token);
	if (thousands) {
		const stripped = token.replaceAll(thousands[1], '');
		return [normalizeDecimal(thousands[2] ? stripped.replace(thousands[2], '.') : stripped)];
	}
	if (PLAIN_OR_DECIMAL.test(token)) return [normalizeDecimal(token.replace(',', '.'))];
	return [token];
}

/** The numbers in `texts`, each in one spelling, to compare others with. */
export function numberKeys(texts: readonly string[]): Set<string> {
	const keys = new Set<string>();
	for (const text of texts) {
		for (const [token] of text.matchAll(TOKEN)) {
			for (const key of keysOf(token)) keys.add(key);
		}
	}
	return keys;
}

function trimBefore(raw: string): string {
	const cleaned = raw.trimStart();
	if (!cleaned) return '';
	const space = /\s$/.test(cleaned) ? ' ' : '';
	const words = cleaned.trimEnd().split(/\s+/);
	return words.length <= CONTEXT_WORDS
		? `${words.join(' ')}${space}`
		: `… ${words.slice(-CONTEXT_WORDS).join(' ')}${space}`;
}

function trimAfter(raw: string): string {
	const cleaned = raw.trimEnd();
	if (!cleaned) return '';
	const space = /^\s/.test(cleaned) ? ' ' : '';
	const words = cleaned.trimStart().split(/\s+/);
	return words.length <= CONTEXT_WORDS
		? `${space}${words.join(' ')}`
		: `${space}${words.slice(0, CONTEXT_WORDS).join(' ')} …`;
}

const period = ({ start, end }: { start: string; end?: string }) => (end ? [start, end] : [start]);

/** The texts of a letter or CV that are checked for unknown numbers. */
export function documentTexts(
	document: { type: 'letter'; content: LetterText } | { type: 'cv'; content: CvContent }
): string[] {
	if (document.type === 'letter')
		return [document.content.greeting, document.content.body, document.content.closing];
	return [document.content.summary, ...document.content.jobs.flatMap(({ bullets }) => bullets)];
}

/** The owner's checked CV details, leaving out contact fields and random job ids. */
export function factTexts(facts: CvFacts): string[] {
	return [
		facts.title,
		facts.summary,
		facts.languages.de,
		facts.languages.en,
		...facts.skills.flatMap(({ name, items }) => [name, ...items]),
		...facts.jobs.flatMap((job) => [
			...period(job),
			job.title,
			job.employer,
			job.place,
			...job.bullets
		]),
		...facts.education.flatMap((course) => [...period(course), course.title, course.place])
	];
}

/** Finds every number in `texts` that is not `known`, in order. */
export function unknownNumbers(
	texts: readonly string[],
	known: ReadonlySet<string>,
	fromPosting: ReadonlySet<string>
): UnknownNumber[] {
	const found: UnknownNumber[] = [];
	for (const text of texts) {
		for (const line of text.split(/\r?\n/)) {
			for (const match of line.matchAll(TOKEN)) {
				const number = match[0];
				const missing = keysOf(number).filter((key) => !known.has(key));
				if (!missing.length) continue;
				found.push({
					before: trimBefore(line.slice(0, match.index)),
					number,
					after: trimAfter(line.slice(match.index + number.length)),
					inPosting: missing.every((key) => fromPosting.has(key))
				});
			}
		}
	}
	return found;
}
