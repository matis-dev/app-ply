import { z } from 'zod';
import type { JobSearch } from '../../schemas';
import { address, getJson, isFrom, readJobs, readRows, whatWorks, type Reply } from './get-json';
import { isWanted, toRemoteJob, type RemoteRow } from './remote';

const API = 'https://himalayas.app/jobs/api/search';
const PAGE_SIZE = 20;
const PAGES = [1, 2, 3];

const pageSchema = z.object({ jobs: z.array(z.unknown()) });
const rowSchema = z.object({
	guid: z.string(),
	applicationLink: z.string(),
	title: z.string(),
	companyName: z.string(),
	employmentType: z.string().nullish(),
	locationRestrictions: z.array(z.string()).default([]),
	description: z.string(),
	/** In seconds. */
	pubDate: z.number().min(0).max(4e9)
});
const HOURS: Record<string, RemoteRow['hours']> = { 'Full Time': 'full', 'Part Time': 'part' };

const toRow = (row: z.infer<typeof rowSchema>): RemoteRow => ({
	title: row.title,
	company: row.companyName,
	countries: row.locationRestrictions,
	hours: HOURS[row.employmentType ?? ''] ?? 'unknown',
	html: row.description
});

export async function search(wanted: JobSearch, signal: AbortSignal): Promise<Reply> {
	const rows: unknown[] = [];
	let more = false;
	const { complete, replies } = await whatWorks(wanted.titles, 1, async (title) => {
		for (const page of PAGES) {
			const url = address(API, { q: title, country: 'DE', sort: 'recent', page });
			const { jobs } = pageSchema.parse(await getJson(url, signal));
			rows.push(...jobs);
			if (jobs.length < PAGE_SIZE) return;
		}
		more = true;
	});
	if (!replies.length && !rows.length) throw new Error('no answer');
	const known = readRows(rows, rowSchema);
	return {
		complete,
		received: new Set(known.map(({ guid }) => guid)).size,
		more,
		jobs: readJobs(
			known.filter((row) => isWanted(toRow(row), wanted)),
			(row) =>
				isFrom('himalayas.app', row.applicationLink)
					? {
							...toRemoteJob(toRow(row)),
							id: `himalayas-${row.guid.split('/').at(-1)}`,
							source: 'himalayas',
							// Unchanged, as the board asks.
							url: row.applicationLink,
							published: new Date(row.pubDate * 1000).toISOString().slice(0, 10)
						}
					: undefined
		)
	};
}
