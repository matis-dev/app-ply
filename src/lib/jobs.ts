import {
	FOUND_MAX,
	JOBS_MAX,
	MATCH_MAX,
	MATCH_TEXT_MAX,
	type ApplicationRecord,
	type Criteria,
	type Job,
	type JobSearch,
	type JobTexts,
	type Language,
	type ListedJob,
	type MatchJob,
	type Ratings
} from './schemas';

/**
 * These say where a click came from, never which job it leads to. When unsure, leave a name out:
 * a job that is wrongly taken for a known one would be skipped.
 */
const TRACKING =
	/^(utm_.*|gclid|gbraid|wbraid|dclid|fbclid|msclkid|mc_cid|mc_eid|gh_src|lever-source|lever-origin)$/i;

/** The same for every link to one job. */
export function linkKey(url: string) {
	const link = URL.parse(url);
	if (!link) return url;
	link.hash = '';
	// Written anew also when nothing is removed, or "%20" and "+" would make two jobs of one.
	link.search = new URLSearchParams(
		[...link.searchParams].filter(([name]) => !TRACKING.test(name))
	).toString();
	return link.href;
}

const outranks = (candidate: ApplicationRecord, known: ApplicationRecord) =>
	Boolean(candidate.appliedAt) !== Boolean(known.appliedAt)
		? Boolean(candidate.appliedAt)
		: candidate.createdAt > known.createdAt;

/** One application per job link. An applied one wins over an analysed one; otherwise the newer one. */
export function knownByLink(records: ApplicationRecord[]): Map<string, ApplicationRecord> {
	const byLink = new Map<string, ApplicationRecord>();
	for (const record of records) {
		if (!record.url) continue;
		const key = linkKey(record.url);
		const known = byLink.get(key);
		if (!known || outranks(record, known)) byLink.set(key, record);
	}
	return byLink;
}

/** How far back a search goes. Older postings are often filled. */
export const DAYS_MAX = 28;
const DAY_MS = 24 * 60 * 60_000;

/** What the job boards get to know. The excluded words and the language stay here. */
export const toSearch = ({
	titles,
	near,
	place,
	radius,
	remoteGermany,
	remoteEurope,
	hours,
	noAgencies
}: Criteria): JobSearch => ({
	titles,
	...(near && { place: { name: place, radius } }),
	remoteGermany,
	remoteEurope,
	hours,
	noAgencies
});

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
const sameJob = ({ title, company, place }: Job) => [title, company, place].map(plain).join('\n');

/** One entry per job and per id, newest first. Of two copies, the one with a text stays. */
export function merge(jobs: Job[]): Job[] {
	const unique = new Map<string, Job>();
	for (const job of jobs) {
		const known = unique.get(sameJob(job));
		if (!known || (!known.text && job.text)) unique.set(sameJob(job), job);
	}
	const ids = new Set<string>();
	return [...unique.values()]
		.filter(({ id }) => !ids.has(id) && ids.add(id))
		.sort((a, b) => b.published.localeCompare(a.published))
		.slice(0, FOUND_MAX);
}

/** Whole words only: "Java" is neither "JavaScript" nor part of it, and "C" is not "C++". */
function mentions(text: string, word: string) {
	const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}+#])`, 'iu').test(text);
}

const COMMON: Record<Language, Set<string>> = {
	de: new Set(
		'und der das mit für wir sie ist eine einen bei von zu im auf dich du deine'.split(' ')
	),
	en: new Set('and the of with to you we for our is are your on as be will this'.split(' '))
};
const CLEARLY = 2;
const WORDS_MIN = 5;

/** The language a posting is written in, or nothing when that is not clear. */
export function languageOf(text: string): Language | undefined {
	const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
	const count = (language: Language) => words.filter((word) => COMMON[language].has(word)).length;
	const [de, en] = [count('de'), count('en')];
	if (de >= WORDS_MIN && de > CLEARLY * en) return 'de';
	return en >= WORDS_MIN && en > CLEARLY * de ? 'en' : undefined;
}

/** A job without a text, or in no clear language, is not in another one as far as we know. */
export function inOtherLanguage({ text = '' }: Job, wanted: Criteria['language']) {
	if (wanted === 'any') return false;
	const language = languageOf(text);
	return language !== undefined && language !== wanted;
}

/**
 * The jobs worth listing, up to a limit that jobs left out here do not count towards. A job from the list before keeps its text and its rating, so neither is
 * asked for twice, and all others are new. Without a list before, nothing is.
 */
export function arrange(
	found: Job[],
	{ excluded }: Pick<Criteria, 'excluded'>,
	previous?: ListedJob[],
	now = Date.now()
): ListedJob[] {
	const known = new Map(previous?.map((job) => [job.id, job]));
	return found
		.filter(({ published }) => now - Date.parse(published) <= (DAYS_MAX + 1) * DAY_MS)
		.filter(
			({ title, company }) => !excluded.some((word) => mentions(`${title}\n${company}`, word))
		)
		.slice(0, JOBS_MAX)
		.map((job) => {
			const { text, rating } = known.get(job.id) ?? {};
			return {
				...job,
				...(!job.text && text && { text }),
				...(rating && { rating }),
				isNew: !!previous && !known.has(job.id)
			};
		});
}

/** `tried` holds jobs that could not be compared, so that they do not hold up the others. */
export const nextToCompare = (
	jobs: ListedJob[],
	tried: ReadonlySet<string> = new Set(),
	known: ReadonlyMap<string, unknown> = new Map()
) =>
	jobs
		.filter(({ id, url, rating }) => !rating && !tried.has(id) && !known.has(linkKey(url)))
		.slice(0, MATCH_MAX);

/** The ratings no longer fit once the profile has changed. */
export const withoutRatings = (jobs: ListedJob[]): ListedJob[] =>
	jobs.map((job) => ({ ...job, rating: undefined }));

export function withTexts(jobs: ListedJob[], texts: JobTexts): ListedJob[] {
	const byId = new Map(texts.map(({ id, text }) => [id, text]));
	return jobs.map((job) => ({ ...job, ...(byId.has(job.id) && { text: byId.get(job.id) }) }));
}

/** Only jobs with a text are compared: a title alone says too little. */
export const toMatch = (jobs: ListedJob[]): MatchJob[] =>
	jobs.flatMap(({ title, company, place, remote, hours, text }, index) =>
		text
			? [
					{
						id: `job-${index + 1}`,
						title,
						company,
						place,
						remote,
						hours,
						text: text.slice(0, MATCH_TEXT_MAX)
					}
				]
			: []
	);

/**
 * `batch` is what `toMatch` got. The first rating of a job counts. An id that the AI was not given
 * counts for none, also when it would be the id of a job that was left out for lack of a text.
 */
export function withRatings(jobs: ListedJob[], batch: ListedJob[], ratings: Ratings): ListedJob[] {
	const rated = new Map(
		batch.map(({ id, text }, index) => [
			id,
			text ? ratings.find((rating) => rating.id === `job-${index + 1}`) : undefined
		])
	);
	return jobs.map((job) => {
		const found = rated.get(job.id);
		return found ? { ...job, rating: { fit: found.fit, reason: found.reason } } : job;
	});
}

/** What New posting is filled in with. Some boards leave the company and the place out of the text. */
export const postingText = ({ title, company, place, text = '' }: Job) =>
	[[title, company, place].filter(Boolean).join('\n'), text].filter(Boolean).join('\n\n');
