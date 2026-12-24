import { fail, type Result } from '../../errors';
import { DAYS_MAX, merge } from '../../jobs';
import type { Found, JobSearch, JobSource } from '../../schemas';
import * as arbeitsagentur from './arbeitsagentur';
import type { Reply } from './get-json';
import * as himalayas from './himalayas';
import * as jobicy from './jobicy';

const TIMEOUT_MS = 40_000;
const boards: Record<JobSource, (wanted: JobSearch, signal: AbortSignal) => Promise<Reply>> = {
	arbeitsagentur: arbeitsagentur.search,
	himalayas: himalayas.search,
	jobicy: jobicy.search
};

/** Asks the boards that the search needs. One that fails, also in part, is named. The rest counts. */
export async function findJobs(search: JobSearch, signal: AbortSignal): Promise<Result<Found>> {
	const asked: JobSource[] = [];
	if (search.place || search.remoteGermany) asked.push('arbeitsagentur');
	if (search.remoteGermany || search.remoteEurope) asked.push('himalayas', 'jobicy');
	const limit = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]);
	const replies = await Promise.allSettled(asked.map((source) => boards[source](search, limit)));
	if (signal.aborted) return fail('cancelled');
	const good = replies.flatMap((reply) => (reply.status === 'fulfilled' ? [reply.value] : []));
	if (!good.length) return fail('jobs-unreachable');
	return {
		ok: true,
		data: {
			jobs: merge(good.flatMap(({ jobs }) => jobs)),
			missing: asked.filter((_, index) => {
				const reply = replies[index];
				return reply.status === 'rejected' || !reply.value.complete;
			}),
			place: good.find(({ place }) => place !== undefined)?.place,
			days: Math.min(DAYS_MAX, ...good.map(({ days = DAYS_MAX }) => days))
		}
	};
}
