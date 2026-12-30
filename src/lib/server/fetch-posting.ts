import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { runInNewContext } from 'node:vm';
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';
import { fail, type Result } from '../errors';
import { POSTING_MAX } from '../schemas';
import { findJob, missingFacts, type JobData } from './job-data';

const MAX_REDIRECTS = 5;
const MIN_READABLE = 200;

const blocked = new BlockList();
for (const [network, prefix] of [
	['0.0.0.0', 8],
	['10.0.0.0', 8],
	['100.64.0.0', 10],
	['127.0.0.0', 8],
	['169.254.0.0', 16],
	['172.16.0.0', 12],
	['192.0.0.0', 24],
	['192.168.0.0', 16],
	['198.18.0.0', 15],
	['224.0.0.0', 4],
	['240.0.0.0', 4]
] as const)
	blocked.addSubnet(network, prefix, 'ipv4');
for (const [network, prefix] of [
	// Holds `::`, `::1`, and an old way to write IPv4 addresses. The next five can lead to one as well.
	['::', 96],
	['::ffff:0:0:0', 96],
	['64:ff9b::', 96],
	['64:ff9b:1::', 48],
	['2001::', 32],
	['2002::', 16],
	['fc00::', 7],
	['fe80::', 10],
	['fec0::', 10],
	['ff00::', 8]
] as const)
	blocked.addSubnet(network, prefix, 'ipv6');

export const isBlockedAddress = (address: string) =>
	blocked.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');

class BlockedAddressError extends Error {}
class PageTooLargeError extends Error {}

type Resolve = (
	host: string,
	options: { all: true },
	callback: (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void
) => void;

export type FetchOptions = {
	signal: AbortSignal;
	timeoutMs?: number;
	readTimeoutMs?: number;
	maxBytes?: number;
	/** Replaced in tests, which can only serve pages from loopback. */
	resolve?: Resolve;
	isBlocked?: (address: string) => boolean;
};

type Page = { status: number; location?: string; type: string; encoding: string; body: Buffer };

function requestPage(url: URL, signal: AbortSignal, options: Required<FetchOptions>) {
	// Checking inside the socket's own lookup means the address checked is the address used.
	const lookup: LookupFunction = (host, wanted, callback) => {
		options.resolve(host, { all: true }, (error, addresses) => {
			if (error) callback(error, '');
			else if (!addresses.length || addresses.some(({ address }) => options.isBlocked(address)))
				callback(new BlockedAddressError(), '');
			else if (wanted.all) callback(null, addresses);
			else callback(null, addresses[0].address, addresses[0].family);
		});
	};
	return new Promise<Page | 'too-large'>((resolve, reject) => {
		const client = url.protocol === 'https:' ? https : http;
		const request = client.get(
			url,
			{
				lookup,
				signal,
				headers: {
					'user-agent': 'Mozilla/5.0 (compatible; app-ply)',
					accept: 'text/html,text/plain;q=0.9',
					'accept-encoding': 'identity'
				}
			},
			(response) => {
				const chunks: Buffer[] = [];
				let size = 0;
				response.on('data', (chunk: Buffer) => {
					size += chunk.length;
					if (size > options.maxBytes) {
						resolve('too-large');
						request.destroy();
					} else chunks.push(chunk);
				});
				response.on('error', reject);
				response.on('end', () =>
					resolve({
						status: Number(response.statusCode),
						location: response.headers.location,
						type: response.headers['content-type'] ?? '',
						encoding: response.headers['content-encoding'] ?? 'identity',
						body: Buffer.concat(chunks)
					})
				);
			}
		);
		request.on('error', reject);
	});
}

function decode(body: Buffer, type: string) {
	const charset = /charset="?([\w-]+)/i.exec(type)?.[1] ?? 'utf-8';
	try {
		return new TextDecoder(charset).decode(body);
	} catch {
		return new TextDecoder().decode(body);
	}
}

const tidy = (text: string) =>
	text
		.replace(/[^\S\n]+/g, ' ')
		.replace(/ ?\n ?/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();

const REMOVED = 'script,style,noscript,template,svg';
const BLOCKS = 'p,li,h1,h2,h3,h4,h5,h6,br,div,tr,section,article,dt,dd';
const LONG_LINE = 40;
// Both run on untrusted text and must not backtrack: no two `\s*` side by side, and no `<` inside a tag.
const HIDDEN_STYLE = /(?:^|;)\s*display\s*:\s*none\s*(?:!important\s*)?(?:;|$)/i;
const HAS_TAG = /<[a-z][^<>]*>/i;

/**
 * Far more than a real posting has. Nested tags take linkedom and Readability seconds to minutes,
 * so the tags are counted before anything is parsed.
 */
const TAGS_MAX = 5000;
/** The same for a whole page, which also has menus, lists, and a footer. */
const PAGE_TAGS_MAX = 20_000;
/** Readability gets slower with every level. With both limits, nested tags take it a few seconds. */
const PAGE_DEPTH_MAX = 100;

/** Counts every `<` before a letter, so no opening tag is missed, however it is written. */
function firstTags(markup: string, max: number) {
	let count = 0;
	for (const { index } of markup.matchAll(/<[a-z]/gi))
		if (++count > max) return markup.slice(0, index);
	return markup;
}

function isTooDeep(document: ReturnType<typeof parseHTML>['document']) {
	const depths = new Map<unknown, number>();
	for (const element of document.querySelectorAll('*')) {
		const depth = (depths.get(element.parentElement) ?? 0) + 1;
		if (depth > PAGE_DEPTH_MAX) return true;
		depths.set(element, depth);
	}
	return false;
}

/** Plain text without scripts and markup, one line per block. Leaves out what follows `tagsMax` tags. */
export function textOf(html: string, dropHidden = false, tagsMax = TAGS_MAX) {
	const markup = firstTags(html, tagsMax);
	const { document } = parseHTML(`<!doctype html><html><body>${markup}</body></html>`);
	const removed = dropHidden ? `${REMOVED},[hidden]` : REMOVED;
	for (const element of document.querySelectorAll(removed)) element.remove();
	if (dropHidden) {
		for (const element of document.querySelectorAll('[style]')) {
			if (HIDDEN_STYLE.test(String(element.getAttribute('style')))) element.remove();
		}
	}
	for (const element of document.querySelectorAll(BLOCKS)) element.after('\n');
	return tidy(document.body.textContent);
}

const compact = (text: string) => text.replace(/\s+/g, '');

/** Escaped tags are decoded first, so that `textOf` counts them too. */
export const descriptionText = (raw: string) => textOf(HAS_TAG.test(raw) ? raw : textOf(raw), true);

function formatJob(job: JobData, description: string) {
	const header = [job.title, job.company, job.place]
		.map((part) => textOf(part))
		.filter(Boolean)
		.join('\n');
	return header ? `${header}\n\n${description}` : description;
}

function replacesPage(description: string, page: string) {
	if (description.length <= page.length) return false;
	// Only what can end up in a posting is compared: line by line, two long texts take many seconds.
	const lines = description
		.slice(0, POSTING_MAX)
		.split('\n')
		.filter((line) => line.length >= LONG_LINE);
	if (!lines.length) return false;
	const onPage = compact(page.slice(0, POSTING_MAX));
	return lines.filter((line) => onPage.includes(compact(line))).length * 2 < lines.length;
}

/** The article text when Readability finds one, otherwise the whole page's text. */
export function readableText(html: string) {
	if (firstTags(html, PAGE_TAGS_MAX) !== html) throw new PageTooLargeError();
	// linkedom only builds a body for a complete document.
	const complete = /<html[\s>]/i.test(html) ? html : `<html><body>${html}</body></html>`;
	const { document } = parseHTML(complete);
	if (isTooDeep(document)) throw new PageTooLargeError();
	// Readability mutates the document, so structured data must be read first.
	const job = findJob(document);
	const body = document.body.innerHTML;
	const article = new Readability(document).parse();
	const articleText = textOf(article?.content ?? '', false, PAGE_TAGS_MAX);
	const page =
		articleText.length >= MIN_READABLE ? articleText : textOf(body, false, PAGE_TAGS_MAX);
	if (!job) return page;
	const description = descriptionText(job.description);
	const useData =
		Boolean(description) && (page.length < MIN_READABLE || replacesPage(description, page));
	const chosen = useData ? formatJob(job, description) : page;
	if (chosen.length < MIN_READABLE) return chosen;
	const facts = missingFacts(job, chosen);
	return facts.length ? `${facts.join('\n')}\n\n${chosen}` : chosen;
}

/**
 * Masses of closing tags, comments, attributes, or escaped characters are slow as well, and no
 * count covers them all. An abort signal cannot interrupt code that never waits, but `vm` can.
 */
function readInTime(html: string, timeout: number) {
	try {
		return runInNewContext('read()', { read: () => readableText(html) }, { timeout }) as string;
	} catch {
		// Out of time, over a limit, or so many nodes that the parser runs out of stack.
		throw new PageTooLargeError();
	}
}

export async function fetchPosting(input: string, given: FetchOptions): Promise<Result<string>> {
	const options: Required<FetchOptions> = {
		timeoutMs: 20_000,
		readTimeoutMs: 10_000,
		maxBytes: 5_000_000,
		resolve: dnsLookup,
		isBlocked: isBlockedAddress,
		...given
	};
	const timeout = AbortSignal.timeout(options.timeoutMs);
	const signal = AbortSignal.any([options.signal, timeout]);
	let url = URL.parse(input);
	try {
		for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
			if (!url || !/^https?:$/.test(url.protocol)) return fail('invalid-url');
			// An address written directly in the link never reaches the lookup above.
			const literal = url.hostname.replace(/^\[|\]$/g, '');
			if (isIP(literal) && options.isBlocked(literal)) return fail('blocked-address');

			const page = await requestPage(url, signal, options);
			if (page === 'too-large') return fail('too-large');
			if (page.status >= 300 && page.status < 400 && page.location) {
				url = URL.parse(page.location, url);
				continue;
			}
			if (page.status !== 200) return fail('page-refused');
			if (page.encoding !== 'identity') return fail('unreadable');
			const source = decode(page.body, page.type);
			const isHtml = /^(text\/html|application\/xhtml)/i.test(page.type);
			if (!isHtml && !/^text\/plain/i.test(page.type)) return fail('unreadable');
			const text = isHtml ? readInTime(source, options.readTimeoutMs) : tidy(source);
			return text.length >= MIN_READABLE
				? { ok: true, data: text.slice(0, POSTING_MAX) }
				: fail('unreadable');
		}
		return fail('page-unreachable');
	} catch (error) {
		if (error instanceof BlockedAddressError) return fail('blocked-address');
		if (error instanceof PageTooLargeError) return fail('too-large');
		if (options.signal.aborted) return fail('cancelled');
		return fail(timeout.aborted ? 'timeout' : 'page-unreachable');
	}
}
