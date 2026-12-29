import { fail, type Result } from '../../errors';
import { plainLetters } from '../../format';
import { companyKey } from '../../jobs';
import {
	companyRequest,
	companySystems,
	httpUrl,
	type CompanyPreview,
	type CompanyRequest,
	type CompanySystem,
	type StartupsReply,
	type Suggestions
} from '../../schemas';
import { isRedirect } from '../source-links';
import { openJobs } from './companies';
import { NotFound, whatWorks } from './get-json';

const AT_ONCE = 4;
const TIMEOUT_MS = 40_000;

type Candidate = { slug: string; fromName: boolean };
type FoundList = CompanyPreview & CompanyRequest;
type CandidateList = { list: FoundList; fromName: boolean };

const validSlug = (slug: string) => companyRequest.safeParse({ system: 'ashby', slug }).success;

/** One part of the website's host, only when it fits the startup's own name. */
function hostSlug(website: string | undefined, joined: string): string | undefined {
	if (!website || !joined) return undefined;
	const host = new URL(website).hostname.toLowerCase();
	if (/^[\d.]+$/.test(host)) return undefined;
	const parts = host.replace(/^www\./, '').split('.');
	if (parts.length < 2) return undefined;
	const [label] = parts;
	if (label.length < 3) return undefined;
	return joined.includes(label) || label.includes(joined) ? label : undefined;
}

function candidatesOf(name: string, website?: string): Candidate[] {
	const ascii = companyKey(name)
		.replace(/\P{ASCII}/gu, (char) => plainLetters[char] ?? char)
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '');
	const words = ascii.match(/[a-z0-9]+/g) ?? [];
	const joined = words.join('');
	const dashed = words.join('-');
	const seen = new Set<string>();
	const add = (slug: string | undefined, fromName: boolean): Candidate[] => {
		if (!slug || seen.has(slug) || !validSlug(slug)) return [];
		seen.add(slug);
		return [{ slug, fromName }];
	};
	return [...add(joined, true), ...add(dashed, true), ...add(hostSlug(website, joined), false)];
}

/**
 * Leaves each name to one startup, or two would show the same list. The startup it is named after
 * comes before one that only has it in its website; otherwise the first one keeps it.
 */
function withoutShared(all: Candidate[][]): Candidate[][] {
	const owners = new Map<string, Candidate>();
	for (const candidate of all.flat()) {
		const owner = owners.get(candidate.slug);
		if (!owner || (candidate.fromName && !owner.fromName)) owners.set(candidate.slug, candidate);
	}
	return all.map((own) => own.filter((candidate) => owners.get(candidate.slug) === candidate));
}

async function probe(
	system: CompanySystem,
	slug: string,
	signal: AbortSignal
): Promise<FoundList | undefined> {
	try {
		return { system, slug, ...(await openJobs({ system, slug }, signal)) };
	} catch (error) {
		if (error instanceof NotFound) return undefined;
		throw error;
	}
}

/** Prefers lists with open jobs, then the startup's own name over its website, then more jobs. */
function better(candidate: CandidateList, current: CandidateList): boolean {
	const hasJobs = candidate.list.open > 0;
	const currentHasJobs = current.list.open > 0;
	if (hasJobs !== currentHasJobs) return hasJobs;
	if (candidate.fromName !== current.fromName) return candidate.fromName;
	return candidate.list.open > current.list.open;
}

function pickList(
	candidates: Candidate[],
	bySlug: ReadonlyMap<string, FoundList[]>
): FoundList | undefined {
	let best: CandidateList | undefined;
	for (const { slug, fromName } of candidates) {
		for (const list of bySlug.get(slug) ?? []) {
			const candidate = { list, fromName };
			if (!best || better(candidate, best)) best = candidate;
		}
	}
	return best?.list;
}

/** Drops duplicate companies, cleans websites, and looks up one public job list per startup. */
export async function findLists(
	raw: StartupsReply['startups'],
	signal: AbortSignal
): Promise<Result<Suggestions>> {
	const seen = new Set<string>();
	const entries = raw.flatMap(({ name, about, url, website: rawWebsite }) => {
		const key = companyKey(name) || name.toLowerCase();
		if (seen.has(key)) return [];
		seen.add(key);
		const parsed = httpUrl.safeParse(rawWebsite.trim()).data;
		const website = parsed && !isRedirect(parsed) ? parsed : undefined;
		const startup = { name, about, url, ...(website && { website }) };
		return [{ startup, own: candidatesOf(name, website) }];
	});
	const candidates = withoutShared(entries.map(({ own }) => own));
	const slugs = candidates.flat().map(({ slug }) => slug);
	if (!slugs.length) {
		return { ok: true, data: { startups: entries.map(({ startup }) => startup), complete: true } };
	}
	const limit = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]);
	const groups = await Promise.all(
		companySystems.map((system) => whatWorks(slugs, AT_ONCE, (slug) => probe(system, slug, limit)))
	);
	if (signal.aborted) return fail('cancelled');
	const bySlug = new Map<string, FoundList[]>();
	for (const group of groups) {
		for (const found of group.replies) {
			if (!found) continue;
			const existing = bySlug.get(found.slug) ?? [];
			existing.push(found);
			bySlug.set(found.slug, existing);
		}
	}
	return {
		ok: true,
		data: {
			startups: entries.map(({ startup }, index) => {
				const list = pickList(candidates[index], bySlug);
				return { ...startup, ...(list && { list }) };
			}),
			complete: groups.every((group) => group.complete)
		}
	};
}
