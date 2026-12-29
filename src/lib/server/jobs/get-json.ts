import type { z } from 'zod';
import { foundJobSchema, POSTING_MAX, type Job } from '../../schemas';
import { descriptionText } from '../fetch-posting';

const TIMEOUT_MS = 20_000;
const BYTES_MAX = 10_000_000;
/** Caps the length before parsing. `descriptionText` limits the number of tags. */
const MARKUP_MAX = 5 * POSTING_MAX;

/** Thrown when a hiring system answers 404, which means there is no list under that name. */
export class NotFound extends Error {
	constructor() {
		super('not found');
	}
}

/**
 * One request to a job board or company job list. The address is always ours; what the owner typed
 * is only ever an encoded value or strict slug in it. Throws on every problem.
 */
export async function getText(
	url: URL,
	signal: AbortSignal,
	headers: Record<string, string> = {}
): Promise<string> {
	const response = await fetch(url, {
		redirect: 'error',
		headers: { 'user-agent': 'app-ply', ...headers },
		signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
	});
	if (response.status === 404) throw new NotFound();
	if (!response.ok) throw new Error('refused');
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of response.body ?? []) {
		size += chunk.length;
		if (size > BYTES_MAX) throw new Error('too large');
		chunks.push(chunk);
	}
	return Buffer.concat(chunks).toString();
}

export async function getJson(
	url: URL,
	signal: AbortSignal,
	headers: Record<string, string> = {}
): Promise<unknown> {
	return JSON.parse(await getText(url, signal, { accept: 'application/json', ...headers }));
}

export function readRows<Row>(rows: unknown[], schema: z.ZodType<Row>): Row[] {
	const known = rows.flatMap((row) => schema.safeParse(row).data ?? []);
	if (rows.length && !known.length) throw new Error('format changed');
	return known;
}

export const address = (base: string, values: Record<string, string | number | undefined>) => {
	const url = new URL(base);
	for (const [name, value] of Object.entries(values))
		if (value !== undefined) url.searchParams.set(name, String(value));
	return url;
};

/**
 * Leaves out rows that cannot be used, such as one with a link to another site. When no row can,
 * the board has changed its format, which must not look like a search without results.
 */
export function readJobs<Row>(rows: Row[], read: (row: Row) => object | undefined): Job[] {
	const jobs = rows.flatMap((row) => foundJobSchema.safeParse(read(row)).data ?? []);
	if (rows.length && !jobs.length) throw new Error('format changed');
	return jobs;
}

export const isFrom = (host: string, url: string) => URL.parse(url)?.origin === `https://${host}`;
export const isHttps = (url: string) => URL.parse(url)?.protocol === 'https:';
export const cleanMarkup = (raw: string) => descriptionText(raw.slice(0, MARKUP_MAX));

export type Reply = {
	jobs: Job[];
	/** False when some requests failed. What the others brought still counts. */
	complete: boolean;
	/** Different jobs that the board sent, before any filter of ours. */
	received: number;
	/** A limit of ours was reached, so the board may hold more. */
	more: boolean;
	days?: number;
	place?: string | null;
};

/** Runs up to `size` at the same time, so that no board gets everything at once. */
export async function inTurns<Item, Reply>(
	items: Item[],
	size: number,
	run: (item: Item) => Promise<Reply>
): Promise<Reply[]> {
	const replies: Reply[] = [];
	for (let start = 0; start < items.length; start += size)
		replies.push(...(await Promise.all(items.slice(start, start + size).map(run))));
	return replies;
}

/** The same, but one that fails does not take the others with it. */
export async function whatWorks<Item, Reply>(
	items: Item[],
	size: number,
	run: (item: Item) => Promise<Reply>
) {
	const replies = await inTurns(items, size, (item) =>
		run(item).then(
			(reply) => [reply],
			() => []
		)
	);
	return { replies: replies.flat(), complete: replies.every(({ length }) => length) };
}
