import { fail, type Result } from '../../errors';
import { isWantedTitle, type FollowedJob } from '../../jobs';
import {
	POSTING_MAX,
	type Company,
	type CompanyPreview,
	type CompanyRequest,
	type CompanySystem,
	type Job,
	type JobSearch
} from '../../schemas';
import { read as ashby } from './ashby';
import { read as greenhouse } from './greenhouse';
import { inTurns, readJobs } from './get-json';
import { read as personio } from './personio';
import { placeText, type Place } from './places';
import { read as recruitee } from './recruitee';

const AT_ONCE = 4;
const PREVIEW_TITLES_MAX = 5;

/** `text` is a function, because cleaning is slow and only wanted jobs need it. */
export type Posting = Pick<Job, 'id' | 'url' | 'title' | 'remote' | 'hours' | 'published'> & {
	places: Place[];
	text: () => string;
};
export type Reader = (slug: string, signal: AbortSignal, withTexts: boolean) => Promise<Posting[]>;

const readers: Record<CompanySystem, Reader> = { ashby, personio, greenhouse, recruitee };

export async function openJobs(
	{ system, slug }: CompanyRequest,
	signal: AbortSignal
): Promise<CompanyPreview> {
	const postings = await readers[system](slug, signal, false);
	const titles = postings.slice(0, PREVIEW_TITLES_MAX).map(({ title }) => title.slice(0, 300));
	return { open: postings.length, titles };
}

export async function preview(
	company: CompanyRequest,
	signal: AbortSignal
): Promise<Result<CompanyPreview>> {
	try {
		return { ok: true, data: await openJobs(company, signal) };
	} catch {
		return fail(signal.aborted ? 'cancelled' : 'company-unreachable');
	}
}

async function searchOne(
	company: Company,
	wanted: Pick<JobSearch, 'titles' | 'hours'>,
	signal: AbortSignal
) {
	const postings = await readers[company.system](company.slug, signal, true);
	const byId = new Map<string, Posting>();
	const all = readJobs(postings, (posting) => {
		byId.set(posting.id, posting);
		return {
			id: posting.id,
			source: company.system,
			url: posting.url,
			title: posting.title.slice(0, 300),
			company: company.name,
			place: placeText(posting.places),
			remote: posting.remote,
			hours: posting.hours,
			published: posting.published
		};
	});
	const jobs = all
		.map((job) => ({ job, posting: byId.get(job.id)! }))
		.filter(
			({ job, posting }) =>
				isWantedTitle(job.title, wanted.titles) &&
				posting.places.some(({ here }) => here) &&
				(wanted.hours === 'any' || job.hours === 'unknown' || job.hours === wanted.hours)
		)
		.map(({ job, posting }) => ({
			job: { ...job, text: posting.text().trim().slice(0, POSTING_MAX) },
			places: posting.places.map(({ name }) => name)
		}));
	return { jobs, received: all.length };
}

export type FollowedReply = {
	jobs: FollowedJob[];
	missing: string[];
	/** Jobs that the companies sent, before any filter of ours. */
	received: number;
	answered: number;
};

/** Asks each system side by side, up to four companies at a time per system. */
export async function search(
	companies: Company[],
	wanted: Pick<JobSearch, 'titles' | 'hours'>,
	signal: AbortSignal
): Promise<FollowedReply> {
	const bySystem = new Map<CompanySystem, Company[]>();
	for (const company of companies) {
		const group = bySystem.get(company.system) ?? [];
		group.push(company);
		bySystem.set(company.system, group);
	}
	const groups = await Promise.all(
		[...bySystem.values()].map((group) =>
			inTurns(group, AT_ONCE, async (company) => {
				try {
					return { ok: true as const, ...(await searchOne(company, wanted, signal)) };
				} catch {
					return { ok: false as const, name: company.name };
				}
			})
		)
	);
	const jobs: FollowedJob[] = [];
	const missing: string[] = [];
	let received = 0;
	let answered = 0;
	for (const result of groups.flat()) {
		if (result.ok) {
			jobs.push(...result.jobs);
			received += result.received;
			answered++;
		} else missing.push(result.name);
	}
	return { jobs, missing, received, answered };
}
