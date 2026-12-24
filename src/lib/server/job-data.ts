import type { parseHTML } from 'linkedom';
import { z } from 'zod';

type Document = ReturnType<typeof parseHTML>['document'];

export type Salary = { text: string; amounts: number[] };
export type JobData = {
	title: string;
	company: string;
	place: string;
	description: string;
	salary?: Salary;
	closes?: string;
};

const TITLE_MAX = 300;
const PLACES_MAX = 3;
/** Small figures such as "45" are too ambiguous to treat as an already-stated salary. */
const MIN_MATCHED_AMOUNT = 1000;

const text = z
	.string()
	.transform((value) => value.replace(/\s+/g, ' ').trim())
	.pipe(z.string().min(1));
const rawText = z.string().trim().min(1);
const named = z.union([text, z.object({ name: text }).transform(({ name }) => name)]);
const currencySchema = z
	.string()
	.trim()
	.regex(/^[A-Z]{3}$/);
const isoDate = z.iso.date();

const PERIODS = new Map([
	['HOUR', 'per hour'],
	['DAY', 'per day'],
	['WEEK', 'per week'],
	['MONTH', 'per month'],
	['YEAR', 'per year']
]);

const MONTHS = [
	'January|Januar|Jan',
	'February|Februar|Feb',
	'March|März|Maerz|Mar',
	'April|Apr',
	'May|Mai',
	'June|Juni|Jun',
	'July|Juli|Jul',
	'August|Aug',
	'September|Sept|Sep',
	'October|Oktober|Oct|Okt',
	'November|Nov',
	'December|Dezember|Dec|Dez'
];

const maybe = <T>(schema: z.ZodType<T>, value: unknown) => schema.safeParse(value).data;
const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);
const list = (value: unknown): unknown[] => (isArray(value) ? value : [value]);

const isJobType = (value: unknown) =>
	typeof value === 'string' && /^(https?:\/\/(www\.)?schema\.org\/)?JobPosting$/.test(value);
const isJobPosting = (entry: Record<string, unknown>) => list(entry['@type']).some(isJobType);

function parseJson(source: string): unknown {
	try {
		return JSON.parse(source);
	} catch {
		return undefined;
	}
}

/** No recursion beyond a top-level list and `@graph`, because the page is untrusted. */
function entries(data: unknown) {
	return list(data).flatMap((item) => {
		if (!isRecord(item)) return [];
		const graph = isArray(item['@graph']) ? item['@graph'].filter(isRecord) : [];
		return [item, ...graph];
	});
}

function locationOf(entry: unknown) {
	const address = isRecord(entry) ? entry.address : undefined;
	const direct = maybe(text, address);
	if (direct) return direct;
	if (!isRecord(address)) return '';
	const town = maybe(text, address.addressLocality) ?? maybe(text, address.addressRegion);
	const country = maybe(named, address.addressCountry);
	return [...new Set([town, country].filter(Boolean))].join(', ');
}

function placeOf(raw: Record<string, unknown>) {
	const locations = [...new Set(list(raw.jobLocation).map(locationOf).filter(Boolean))];
	const places = [
		...locations.slice(0, PLACES_MAX),
		...(locations.length > PLACES_MAX ? ['…'] : [])
	];
	if (raw.jobLocationType === 'TELECOMMUTE' && !places.includes('Remote')) places.push('Remote');
	return places.join('; ');
}

function parseNumber(source: string) {
	const trimmed = source.trim();
	// Grouped thousands: "65.000", "1,200,000".
	if (/^\d{1,3}([.,]\d{3})+$/.test(trimmed)) return Number(trimmed.replace(/[.,]/g, ''));
	// Mixed thousands and decimals: "65,000.50" or "65.000,50".
	if (/^\d{1,3}(,\d{3})+\.\d+$/.test(trimmed)) return Number(trimmed.replace(/,/g, ''));
	if (/^\d{1,3}(\.\d{3})+,\d+$/.test(trimmed))
		return Number(trimmed.replace(/\./g, '').replace(',', '.'));
	// Plain integer or decimal: "65000", "65000.00", "45,5".
	if (/^\d+([.,]\d+)?$/.test(trimmed)) return Number(trimmed.replace(',', '.'));
	return undefined;
}

function amount(raw: unknown) {
	const value =
		typeof raw === 'number' ? raw : typeof raw === 'string' ? parseNumber(raw) : undefined;
	return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;
}

function payOf(quant: Record<string, unknown>): Salary | undefined {
	const low = amount(quant.minValue);
	const high = amount(quant.maxValue);
	if (low && high && low !== high) return { text: `${low}–${high}`, amounts: [low, high] };
	if (low && !high) return { text: `from ${low}`, amounts: [low] };
	if (high && !low) return { text: `up to ${high}`, amounts: [high] };
	const exact = low ?? amount(quant.value);
	return exact ? { text: String(exact), amounts: [exact] } : undefined;
}

function salaryOf(raw: unknown): Salary | undefined {
	if (!isRecord(raw)) return undefined;
	const quant = isRecord(raw.value) ? raw.value : { value: raw.value };
	const pay = payOf(quant);
	if (!pay) return undefined;
	const currency = maybe(currencySchema, raw.currency);
	const unit = maybe(text, quant.unitText)?.toUpperCase();
	const period = unit ? PERIODS.get(unit) : undefined;
	return { ...pay, text: [pay.text, currency, period].filter(Boolean).join(' ') };
}

function closesOf(raw: unknown) {
	const value = maybe(text, raw);
	return value ? maybe(isoDate, value.slice(0, 10)) : undefined;
}

/** Finds the single `JobPosting` in a document's JSON-LD scripts, or returns `undefined`. */
export function findJob(document: Document): JobData | undefined {
	const postings = [...document.querySelectorAll('script[type="application/ld+json" i]')]
		.flatMap((script) => entries(parseJson(script.textContent)))
		.filter(isJobPosting);
	if (postings.length !== 1) return undefined;
	const [raw] = postings;
	const description = maybe(rawText, raw.description);
	if (!description) return undefined;
	return {
		title: (maybe(text, raw.title) ?? '').slice(0, TITLE_MAX),
		company: (maybe(named, raw.hiringOrganization) ?? '').slice(0, TITLE_MAX),
		place: placeOf(raw),
		description,
		salary: salaryOf(raw.baseSalary),
		closes: closesOf(raw.validThrough)
	};
}

function hasAmount(value: number, source: string) {
	if (value < MIN_MATCHED_AMOUNT) return false;
	const [whole, frac] = String(value).split('.');
	const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, "[.,\\s']?");
	const pattern = frac
		? `(?<!\\d)(?<!\\d[.,])${grouped}[.,]${frac}0*(?!\\d)`
		: `(?<!\\d)(?<!\\d[.,])${grouped}(?!\\d)(?![.,]\\d{3})`;
	return new RegExp(pattern).test(source);
}

const hasSalary = ({ amounts }: Salary, source: string) =>
	amounts.every((value) => hasAmount(value, source));

function hasDate(day: string, source: string) {
	const [year, month, date] = day.split('-');
	const m = month.replace(/^0/, '0?');
	const d = date.replace(/^0/, '0?');
	const name = MONTHS[Number(month) - 1];
	const pattern = new RegExp(
		`(?<!\\d)(?:${year}-${month}-${date}|${d}\\.${m}\\.${year}|(?:${d}/${m}|${m}/${d})/${year}|${d}\\.?\\s+(?:${name})\\.?\\s+${year})(?!\\d)|\\b(?:${name})\\.?\\s+${d},?\\s+${year}(?!\\d)`,
		'i'
	);
	return pattern.test(source);
}

/** Facts from structured data that the posting text lacks, as lines to place at the top. */
export function missingFacts(job: JobData, source: string) {
	const lines: string[] = [];
	if (job.salary && !hasSalary(job.salary, source)) lines.push(`Salary: ${job.salary.text}`);
	if (job.closes && !hasDate(job.closes, source)) lines.push(`Closing date: ${job.closes}`);
	return lines;
}
