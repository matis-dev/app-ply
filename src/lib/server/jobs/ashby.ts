import { z } from 'zod';
import type { Job } from '../../schemas';
import type { Posting } from './companies';
import { getJson, isFrom, readRows } from './get-json';
import { isHere, type Place } from './places';

const API = 'https://api.ashbyhq.com/posting-api/job-board';
const HOST = 'jobs.ashbyhq.com';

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

const placesOf = (row: Row): Place[] =>
	[{ location: row.location, address: row.address }, ...row.secondaryLocations].map(
		({ location, address }) => ({
			name: location.trim(),
			here: isHere(address?.postalAddress?.addressCountry)
		})
	);

export async function read(slug: string, signal: AbortSignal): Promise<Posting[]> {
	const { jobs: rows } = pageSchema.parse(await getJson(new URL(`${API}/${slug}`), signal));
	return readRows(rows, rowSchema)
		.filter(({ isListed }) => isListed)
		.map((row) => ({
			id: `ashby-${row.id}`,
			url: isFrom(HOST, row.jobUrl) ? row.jobUrl : '',
			title: row.title,
			places: placesOf(row),
			remote: REMOTE[row.workplaceType ?? ''] ?? 'unknown',
			hours: HOURS[row.employmentType ?? ''] ?? 'unknown',
			published: row.publishedAt.slice(0, 10),
			text: () => row.descriptionPlain
		}));
}
