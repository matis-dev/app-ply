import { stated } from './posting-facts';
import {
	companyRequest,
	companySystems,
	followKey,
	FOUND_MAX,
	JOBS_MAX,
	MATCH_MAX,
	MATCH_TEXT_MAX,
	type ApplicationRecord,
	type Company,
	type CompanyRequest,
	type CompanySystem,
	type Criteria,
	type Job,
	type JobBoard,
	type JobSearch,
	type JobsRequest,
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

/** Only additions that say who may apply. Other brackets, such as "(Senior)", are part of the title. */
const GENDERS =
	/[([]\s*(?:(?:[mwfdxi]|div\.?)(?:\s?[/|,*]\s?(?:[mwfdxi]|div\.?))+|gn|a\*|all genders?(?: welcome)?)\s*[)\]]|\s[mwfdxi](?:[/|][mwfdxi]){2,}\s*$/giu;
const LEGAL_FORMS = new Set(
	'gmbh ggmbh mbh ag se kg kgaa ohg gbr ug haftungsbeschränkt ek ev eg inc ltd limited llc corp plc bv sa co'.split(
		' '
	)
);

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
/** Keeps "+" and "#", or "C++", "C#", and "C" would be one language. */
const words = (text: string) => plain(text.normalize('NFKC').replace(/[^\p{L}\p{N}+#]+/gu, ' '));
/** A title of nothing but signs stays as it is, or two such titles would be the same. */
export const titleKey = (title: string) => words(title.replace(GENDERS, ' ')) || plain(title);
export function companyKey(company: string) {
	const parts = words(company.replaceAll('.', '')).split(' ');
	while (parts.length > 1 && LEGAL_FORMS.has(parts.at(-1)!)) parts.pop();
	return parts.join(' ');
}

/** Empty when title or company is missing or "Not stated", so unknown ones never match each other. */
export function nameKey({ title, company }: Pick<Job, 'title' | 'company'>) {
	if (!stated(title) || !stated(company)) return '';
	const right = companyKey(company);
	return right ? `${titleKey(title)}\n${right}` : '';
}

const outranks = (candidate: ApplicationRecord, known: ApplicationRecord) =>
	Boolean(candidate.appliedAt) !== Boolean(known.appliedAt)
		? Boolean(candidate.appliedAt)
		: candidate.createdAt > known.createdAt;

function indexKnown(
	records: ApplicationRecord[],
	keyOf: (record: ApplicationRecord) => string
): Map<string, ApplicationRecord> {
	const known = new Map<string, ApplicationRecord>();
	for (const record of records) {
		const key = keyOf(record);
		if (!key) continue;
		const previous = known.get(key);
		if (!previous || outranks(record, previous)) known.set(key, record);
	}
	return known;
}

/** One application per job link. An applied one wins over an analysed one; otherwise the newer one. */
export const knownByLink = (records: ApplicationRecord[]) =>
	indexKnown(records, ({ url }) => (url ? linkKey(url) : ''));

const recordKey = ({ analysis }: ApplicationRecord) =>
	nameKey({ title: analysis.role.title, company: analysis.company.name });

/** One application per job title and company. An applied one wins; otherwise the newer one. */
export const knownByName = (records: ApplicationRecord[]) => indexKnown(records, recordKey);

export type KnownJobs = {
	byLink: ReadonlyMap<string, ApplicationRecord>;
	byName: ReadonlyMap<string, ApplicationRecord>;
};

export const knownJobs = (records: ApplicationRecord[]): KnownJobs => ({
	byLink: knownByLink(records),
	byName: knownByName(records)
});

export type KnownMatch =
	| { certain: ApplicationRecord; possible?: undefined }
	| { certain?: undefined; possible: ApplicationRecord };

/** Certain when the link is already an application; otherwise possible when title and company match. */
export function knownAs(
	job: Pick<Job, 'url' | 'title' | 'company'>,
	known: KnownJobs
): KnownMatch | undefined {
	const certain = known.byLink.get(linkKey(job.url));
	if (certain) return { certain };
	const key = nameKey(job);
	if (!key) return undefined;
	const possible = known.byName.get(key);
	return possible ? { possible } : undefined;
}

/** The best other application with the same title and company, or nothing. */
export function sameJobElsewhere(
	record: ApplicationRecord,
	records: ApplicationRecord[]
): ApplicationRecord | undefined {
	const key = recordKey(record);
	if (!key) return undefined;
	return knownByName(records.filter(({ id }) => id !== record.id)).get(key);
}

/** How far back a search goes. Older postings are often filled. */
export const DAYS_MAX = 28;
const DAY_MS = 24 * 60 * 60_000;

const SYSTEMS: ReadonlySet<string> = new Set(companySystems);
export const isFollowed = ({ source }: Pick<Job, 'source'>) => SYSTEMS.has(source);

const COMPANY_PATTERNS: [CompanySystem, RegExp][] = [
	['ashby', /^https:\/\/jobs\.ashbyhq\.com\/([^/?#]+)/],
	['personio', /^https:\/\/([^/:@]+)\.jobs\.personio\.(?:de|com)\//],
	['greenhouse', /^https:\/\/(?:job-)?boards(?:\.eu)?\.greenhouse\.io\/([^/?#]+)/],
	['recruitee', /^https:\/\/([^/:@]+)\.recruitee\.com\//]
];

const COMPANY_PAGES: Record<CompanySystem, (slug: string) => string> = {
	ashby: (slug) => `https://jobs.ashbyhq.com/${slug}`,
	personio: (slug) => `https://${slug}.jobs.personio.de/`,
	greenhouse: (slug) => `https://job-boards.greenhouse.io/${slug}`,
	recruitee: (slug) => `https://${slug}.recruitee.com/`
};

/** The public job page of a company on its hiring system. */
export const companyPage = ({ system, slug }: CompanyRequest) => COMPANY_PAGES[system](slug);

/** Leaves out startups whose job list or company name is already followed. */
export function notFollowed<T extends { name: string; list?: CompanyRequest }>(
	startups: T[],
	followed: Company[]
): T[] {
	if (!followed.length) return startups;
	const lists = new Set(followed.map(followKey));
	const names = new Set(followed.map(({ name }) => companyKey(name)).filter(Boolean));
	return startups.filter(
		({ name, list }) => !(list && lists.has(followKey(list))) && !names.has(companyKey(name))
	);
}

/** Reads a supported company job page link before any request leaves the browser. */
export function companyFrom(input: string): CompanyRequest | undefined {
	const url = URL.parse(input.trim());
	if (!url) return undefined;
	for (const [system, pattern] of COMPANY_PATTERNS) {
		const slug = pattern.exec(url.href)?.[1];
		if (!slug) continue;
		if (system === 'greenhouse' && slug.toLowerCase() === 'embed') return undefined;
		return companyRequest.safeParse({ system, slug }).data;
	}
	return undefined;
}

const LEVELS = new Set('senior sr junior jr mid lead principal staff'.split(' '));
/** "Softwareentwicklerin", "Software Developer", and "Software Engineer" have the same words. */
const titleWords = (title: string) =>
	titleKey(title)
		.replace(/\b(front|back|full) (end|stack)\b/g, '$1$2')
		.replace(/(engineer|developer|entwickler)(?: ?in(?:nen)?)?(?![\p{L}\p{N}])/gu, ' developer')
		.trim()
		.split(/\s+/);
/** The level is part of what counts only when nothing else was asked for. */
function needed(title: string) {
	const all = titleWords(title);
	const rest = all.filter((word) => !LEVELS.has(word));
	return rest.length ? rest : all;
}
export function isWantedTitle(title: string, wanted: string[]) {
	const has = new Set(titleWords(title));
	return wanted.some((one) => needed(one).every((word) => has.has(word)));
}

/** What the search task gets. The excluded words and the language stay here. */
export const toSearch = (
	{ titles, near, place, radius, remoteGermany, remoteEurope, hours, noAgencies }: Criteria,
	companies: Company[] = []
): JobsRequest => ({
	titles,
	...(near && { place: { name: place, radius } }),
	remoteGermany,
	remoteEurope,
	hours,
	noAgencies,
	...(companies.length && { companies })
});

/** The boards that a search asks. The form names them before, and the helper asks them. */
export const boardsFor = ({
	place,
	remoteGermany,
	remoteEurope
}: Pick<JobSearch, 'place' | 'remoteGermany' | 'remoteEurope'>): JobBoard[] => [
	...(place || remoteGermany ? (['arbeitsagentur'] as const) : []),
	...(remoteGermany || remoteEurope ? (['himalayas', 'jobicy'] as const) : [])
];

const sameJob = ({ title, company, place }: Job) =>
	[titleKey(title), companyKey(company), plain(place)].join('\n');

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

/** Job boards write these in German, and followed companies in either language. */
const ENGLISH = new Map([
	['deutschland', 'germany'],
	['hannover', 'hanover'],
	['köln', 'cologne'],
	['münchen', 'munich'],
	['nürnberg', 'nuremberg']
]);
/** With a space on both sides, so that only whole words are found in it. */
const placeKey = (place: string) =>
	` ${words(place)
		.split(' ')
		.map((word) => ENGLISH.get(word) ?? word)
		.join(' ')} `;
/** "Berlin" is also "Berlin, Germany" and "Berlin HQ". */
const samePlace = (a: string, b: string) => a.includes(b) || b.includes(a);

/** A job with every place that the company names. The job itself only shows the first few. */
export type FollowedJob = { job: Job; places: string[] };

/**
 * Leaves out what a followed company lists itself. Everyone writes places differently, so one in
 * common is enough. A posting without a text takes the place of none.
 */
export function withoutCopies(board: Job[], followed: FollowedJob[]): Job[] {
	const own = new Map<string, string[]>();
	for (const { job, places } of followed) {
		const key = nameKey(job);
		if (key && job.text) own.set(key, [...(own.get(key) ?? []), ...places.map(placeKey)]);
	}
	return board.filter((job) => {
		const theirs = own.get(nameKey(job)) ?? [];
		return !job.place
			.split(',')
			.map(placeKey)
			.some((place) => theirs.some((other) => samePlace(place, other)));
	});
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
	const kept = found
		.filter((job) => isFollowed(job) || now - Date.parse(job.published) <= (DAYS_MAX + 1) * DAY_MS)
		.filter(
			({ title, company }) => !excluded.some((word) => mentions(`${title}\n${company}`, word))
		);
	const followed = kept.filter(isFollowed);
	const board = kept.filter((job) => !isFollowed(job));
	return [...followed, ...board]
		.slice(0, JOBS_MAX)
		.sort((a, b) => b.published.localeCompare(a.published))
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
) => {
	const open = jobs.filter(
		({ id, url, rating }) => !rating && !tried.has(id) && !known.has(linkKey(url))
	);
	return [...open.filter(isFollowed), ...open.filter((job) => !isFollowed(job))].slice(
		0,
		MATCH_MAX
	);
};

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
