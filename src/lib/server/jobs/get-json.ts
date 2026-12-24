import { foundJobSchema, type Job } from '../../schemas';

const TIMEOUT_MS = 20_000;
const BYTES_MAX = 10_000_000;

/**
 * One request to a job board. The address is always ours; what the owner typed is only ever an
 * encoded value in it. Throws on every problem, which the search reports as a missing board.
 */
export async function getJson(
	url: URL,
	signal: AbortSignal,
	headers: Record<string, string> = {}
): Promise<unknown> {
	const response = await fetch(url, {
		redirect: 'error',
		headers: { accept: 'application/json', 'user-agent': 'app-ply', ...headers },
		signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
	});
	if (!response.ok) throw new Error('refused');
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of response.body ?? []) {
		size += chunk.length;
		if (size > BYTES_MAX) throw new Error('too large');
		chunks.push(chunk);
	}
	return JSON.parse(Buffer.concat(chunks).toString());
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

export type Reply = {
	jobs: Job[];
	/** False when some requests failed. What the others brought still counts. */
	complete: boolean;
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
