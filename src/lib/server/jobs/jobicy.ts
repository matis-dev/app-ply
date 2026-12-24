import { z } from 'zod';
import type { JobSearch } from '../../schemas';
import { address, getJson, isFrom, readJobs, type Reply } from './get-json';
import { isWanted, toRemoteJob, type RemoteRow } from './remote';

const API = 'https://jobicy.com/api/jobs';
const COUNT = 100;

const pageSchema = z.object({ jobs: z.array(z.unknown()) });
const rowSchema = z.object({
	id: z.union([z.string(), z.number()]),
	url: z.string(),
	jobTitle: z.string(),
	companyName: z.string(),
	jobTypeSlugs: z.array(z.string()).default([]),
	/** Such as "Germany,  UK" or "Anywhere". */
	jobGeo: z.string().default('Anywhere'),
	jobDescription: z.string(),
	pubDate: z.string()
});

const toRow = (row: z.infer<typeof rowSchema>): RemoteRow => ({
	title: row.jobTitle,
	company: row.companyName,
	countries: row.jobGeo === 'Anywhere' ? [] : row.jobGeo.split(',').map((name) => name.trim()),
	hours:
		(['full', 'part'] as const).find((hours) => row.jobTypeSlugs.includes(`${hours}-time`)) ??
		'unknown',
	html: row.jobDescription
});

export async function search(wanted: JobSearch, signal: AbortSignal): Promise<Reply> {
	// In quotation marks a title is searched as a phrase, and a comma means "or".
	const tag = wanted.titles.map((title) => `"${title.replace(/[",]/g, ' ')}"`).join(',');
	const url = address(API, { count: COUNT, geo: 'germany', tag });
	const { jobs: rows } = pageSchema.parse(await getJson(url, signal));
	const known = rows.flatMap((row) => rowSchema.safeParse(row).data ?? []);
	if (rows.length && !known.length) throw new Error('format changed');
	return {
		complete: true,
		jobs: readJobs(
			known.filter((row) => isWanted(toRow(row), wanted)),
			(row) =>
				isFrom('jobicy.com', row.url)
					? {
							...toRemoteJob(toRow(row)),
							id: `jobicy-${row.id}`,
							source: 'jobicy',
							url: row.url,
							published: row.pubDate.slice(0, 10)
						}
					: undefined
		)
	};
}
