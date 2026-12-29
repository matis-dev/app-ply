import { fail, type Result } from '../../errors';
import { boardsFor, DAYS_MAX, merge, withoutCopies } from '../../jobs';
import type { Found, JobBoard, JobSearch, JobsRequest } from '../../schemas';
import * as arbeitsagentur from './arbeitsagentur';
import { search as searchCompanies } from './companies';
import type { Reply } from './get-json';
import * as himalayas from './himalayas';
import * as jobicy from './jobicy';

const TIMEOUT_MS = 40_000;
const boards: Record<JobBoard, (wanted: JobSearch, signal: AbortSignal) => Promise<Reply>> = {
	arbeitsagentur: arbeitsagentur.search,
	himalayas: himalayas.search,
	jobicy: jobicy.search
};

/** Asks the boards and followed companies side by side. Anything that fails is named; the rest counts. */
export async function findJobs(request: JobsRequest, signal: AbortSignal): Promise<Result<Found>> {
	const { companies = [], ...search } = request;
	const asked = boardsFor(search);
	const limit = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]);
	const [replies, followed] = await Promise.all([
		Promise.allSettled(asked.map((source) => boards[source](search, limit))),
		companies.length ? searchCompanies(companies, search, limit) : undefined
	]);
	if (signal.aborted) return fail('cancelled');
	const good = replies.flatMap((reply) => (reply.status === 'fulfilled' ? [reply.value] : []));
	if (!good.length && !followed?.answered) return fail('jobs-unreachable');
	const own = followed?.jobs ?? [];
	const listed = good.flatMap(({ jobs }) => jobs);
	return {
		ok: true,
		data: {
			jobs: merge([...own.map(({ job }) => job), ...withoutCopies(listed, own)]),
			missing: asked.filter((_, index) => {
				const reply = replies[index];
				return reply.status === 'rejected' || !reply.value.complete;
			}),
			received: Object.fromEntries(
				asked.flatMap((source, index) => {
					const reply = replies[index];
					if (reply.status === 'rejected') return [];
					return [[source, { count: reply.value.received, more: reply.value.more }]];
				})
			),
			...(followed && { followed: { missing: followed.missing, received: followed.received } }),
			place: good.find(({ place }) => place !== undefined)?.place,
			days: Math.min(DAYS_MAX, ...good.map(({ days = DAYS_MAX }) => days))
		}
	};
}
