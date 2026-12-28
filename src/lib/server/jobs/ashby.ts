import { z } from 'zod';
import { fail, type Result } from '../../errors';
import { isWantedTitle, type FollowedJob } from '../../jobs';
import {
	POSTING_MAX,
	type Company,
	type CompanyPreview,
	type Job,
	type JobSearch
} from '../../schemas';
import { getJson, inTurns, isFrom, readJobs } from './get-json';

const API = 'https://api.ashbyhq.com/posting-api/job-board';
const HOST = 'jobs.ashbyhq.com';
const AT_ONCE = 4;
const PLACES_MAX = 3;
const PREVIEW_TITLES_MAX = 5;

const HERE = new Set(['germany', 'deutschland', 'de', 'deu', 'european union', 'eu', 'europe']);

const addressSchema = z
	.object({
		postalAddress: z
			.object({
				addressCountry: z.string().nullish()
			})
			.nullish()
	})
	.nullish();

const secondarySchema = z.object({
	location: z.string(),
	address: addressSchema
});

const pageSchema = z.object({ jobs: z.array(z.unknown()) });
const rowSchema = z.object({
	id: z.string(),
	title: z.string().trim().min(1),
	location: z.string().default(''),
	secondaryLocations: z.array(secondarySchema).default([]),
	address: addressSchema,
	/** `isRemote` is also true for hybrid jobs, so only `workplaceType` counts. */
	workplaceType: z.string().nullish(),
	employmentType: z.string().nullish(),
	publishedAt: z.string(),
	isListed: z.boolean().default(true),
	jobUrl: z.string(),
	descriptionPlain: z.string().default('')
});
type Row = z.infer<typeof rowSchema>;

const REMOTE: Record<string, Job['remote']> = {
	Remote: 'full',
	Hybrid: 'partial',
	OnSite: 'none'
};
const HOURS: Record<string, Job['hours']> = {
	FullTime: 'full',
	PartTime: 'part'
};

type Place = { name: string; here: boolean };

const isHere = (address: z.infer<typeof addressSchema>) => {
	const country = address?.postalAddress?.addressCountry?.trim().toLowerCase() ?? '';
	return !country || HERE.has(country);
};

const placesOf = (row: Row): Place[] =>
	[{ location: row.location, address: row.address }, ...row.secondaryLocations].map(
		({ location, address }) => ({ name: location.trim(), here: isHere(address) })
	);

function placeText(places: Place[]) {
	const ordered = [...places.filter(({ here }) => here), ...places.filter(({ here }) => !here)]
		.map(({ name }) => name)
		.filter(Boolean);
	const unique = [...new Set(ordered)];
	return [...unique.slice(0, PLACES_MAX), ...(unique.length > PLACES_MAX ? ['…'] : [])]
		.join('; ')
		.slice(0, 300);
}

async function loadListed(slug: string, signal: AbortSignal): Promise<Row[]> {
	const { jobs: rows } = pageSchema.parse(await getJson(new URL(`${API}/${slug}`), signal));
	const known = rows.flatMap((row) => rowSchema.safeParse(row).data ?? []);
	if (rows.length && !known.length) throw new Error('format changed');
	return known.filter(({ isListed }) => isListed);
}

export async function preview(slug: string, signal: AbortSignal): Promise<Result<CompanyPreview>> {
	try {
		const listed = await loadListed(slug, signal);
		const titles = listed.slice(0, PREVIEW_TITLES_MAX).map(({ title }) => title.slice(0, 300));
		return { ok: true, data: { open: listed.length, titles } };
	} catch {
		return fail(signal.aborted ? 'cancelled' : 'company-unreachable');
	}
}

async function searchOne(
	company: Company,
	wanted: Pick<JobSearch, 'titles' | 'hours'>,
	signal: AbortSignal
) {
	const listed = await loadListed(company.slug, signal);
	const placesById = new Map<string, Place[]>();
	const all = readJobs(listed, (row) => {
		if (!isFrom(HOST, row.jobUrl)) return undefined;
		const places = placesOf(row);
		const id = `ashby-${row.id}`;
		placesById.set(id, places);
		return {
			id,
			source: 'ashby',
			url: row.jobUrl,
			title: row.title.slice(0, 300),
			company: company.name,
			place: placeText(places),
			remote: REMOTE[row.workplaceType ?? ''] ?? 'unknown',
			hours: HOURS[row.employmentType ?? ''] ?? 'unknown',
			published: row.publishedAt.slice(0, 10),
			text: row.descriptionPlain.trim().slice(0, POSTING_MAX)
		};
	});
	const jobs = all
		.map((job) => ({ job, places: placesById.get(job.id)! }))
		.filter(
			({ job, places }) =>
				isWantedTitle(job.title, wanted.titles) &&
				places.some(({ here }) => here) &&
				(wanted.hours === 'any' || job.hours === 'unknown' || job.hours === wanted.hours)
		)
		.map(({ job, places }) => ({ job, places: places.map(({ name }) => name) }));
	return { jobs, leftOut: all.length - jobs.length };
}

export type FollowedReply = {
	jobs: FollowedJob[];
	missing: string[];
	leftOut: number;
	answered: number;
};

/** Reads followed companies up to four at a time. One that fails is named; the rest still count. */
export async function search(
	companies: Company[],
	wanted: Pick<JobSearch, 'titles' | 'hours'>,
	signal: AbortSignal
): Promise<FollowedReply> {
	const results = await inTurns(companies, AT_ONCE, async (company) => {
		try {
			return { ok: true as const, ...(await searchOne(company, wanted, signal)) };
		} catch {
			return { ok: false as const, name: company.name };
		}
	});
	const jobs: FollowedJob[] = [];
	const missing: string[] = [];
	let leftOut = 0;
	let answered = 0;
	for (const result of results) {
		if (result.ok) {
			jobs.push(...result.jobs);
			leftOut += result.leftOut;
			answered++;
		} else missing.push(result.name);
	}
	return { jobs, missing, leftOut, answered };
}
