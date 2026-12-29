import { m } from '#lib/paraglide/messages.js';
import type { Fit, Found, Job, JobBoard, JobSearch, JobSource } from '../schemas';

/** Proper names, so they are not translated. */
export const boardNames: Record<JobBoard, string> = {
	arbeitsagentur: 'Bundesagentur für Arbeit',
	himalayas: 'Himalayas',
	jobicy: 'Jobicy'
};
const isBoard = (source: JobSource): source is JobBoard => Object.hasOwn(boardNames, source);
export const sourceOf = ({ source, company }: Pick<Job, 'source' | 'company'>) =>
	isBoard(source) ? boardNames[source] : m.jobs_company_page({ company });
/** Host of a followed job's link in ASCII/punycode so the destination is clear; empty for a board. */
export const siteOf = ({ source, url }: Pick<Job, 'source' | 'url'>) =>
	isBoard(source) ? '' : (URL.parse(url)?.hostname ?? '');
/** `tone` is a class from app.css. The label always stands with it, so colour never says it alone. */
export const fitNames: Record<Fit, { label: () => string; tone: string }> = {
	good: { label: m.jobs_good, tone: 'good' },
	possible: { label: m.jobs_possible, tone: 'careful' },
	poor: { label: m.jobs_poor, tone: 'bad' }
};
export const remoteNames: Record<Job['remote'], () => string> = {
	full: m.jobs_remote_full,
	partial: m.jobs_remote_partial,
	none: m.jobs_remote_none,
	unknown: m.jobs_remote_unknown
};
export const hoursNames: Record<Job['hours'], () => string> = {
	full: m.jobs_full,
	part: m.jobs_part,
	unknown: m.jobs_hours_unknown
};
/** How many jobs a company has open, as a sentence. */
export const openCount = (count: number) => {
	if (!count) return m.companies_open_none();
	return count === 1 ? m.companies_open_one() : m.companies_open({ count });
};
export const followedCount = (count: number) =>
	count === 1 ? m.jobs_followed_one() : m.jobs_followed_many({ count });
/**
 * What a board gets, in the words of the form. A filter that only app-ply applies is left out, such
 * as the hours for Himalayas and Jobicy. `days` is how far back Germany's job board was searched.
 */
export function sentTo(
	board: JobBoard,
	{ titles, place, remoteGermany, hours, noAgencies }: JobSearch,
	days: number
): string[] {
	const wanted = titles.join(', ');
	if (board !== 'arbeitsagentur') return [wanted, m.jobs_sent_open()];
	return [
		wanted,
		...(place ? [m.jobs_sent_place({ place: place.name, km: place.radius })] : []),
		...(remoteGermany ? [m.jobs_sent_germany()] : []),
		...(hours === 'any' ? [] : [hoursNames[hours]()]),
		...(noAgencies ? [m.jobs_agencies()] : []),
		m.jobs_sent_days({ days })
	];
}
/** A sentence for the boards, and one for the companies, that did not answer in full. */
export const gapsIn = ({ missing, followed }: Pick<Found, 'missing' | 'followed'>): string[] => [
	...(missing.length
		? [m.jobs_missing({ boards: missing.map((board) => boardNames[board]).join(', ') })]
		: []),
	...(followed?.missing.length
		? [m.jobs_companies_missing({ companies: followed.missing.join(', ') })]
		: [])
];
/** Only a remote job can be without a place, when it names no country. */
export const placeOf = ({ place, remote }: Job) =>
	place || (remote === 'full' ? m.jobs_place_open() : '');
