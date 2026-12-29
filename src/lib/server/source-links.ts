import { httpUrl } from '../schemas';

/** Gemini's search names its sources only through this redirect. */
const REDIRECTS = 'https://vertexaisearch.cloud.google.com';
const TIMEOUT_MS = 5000;

export const isRedirect = (url: string) => new URL(url).origin === REDIRECTS;

/**
 * Reads where the redirect leads without going there. Nothing comes back when it leads nowhere: the
 * AI sometimes miscopies one, and a source that cannot be opened proves nothing.
 */
async function realLink(url: string, signal: AbortSignal) {
	if (!isRedirect(url)) return url;
	try {
		const { status, headers } = await fetch(url, {
			method: 'HEAD',
			redirect: 'manual',
			signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
		});
		// Google is busy or broken, which says nothing about the link.
		if (status === 429 || status >= 500) return url;
		return httpUrl.safeParse(headers.get('location')).data;
	} catch {
		// Out of reach says nothing about it either.
		return url;
	}
}

/** The AI chooses these addresses, so the helper opens none but Google's own redirects. */
export async function withRealLinks<Item extends { url: string }>(
	items: Item[],
	signal: AbortSignal
): Promise<Item[]> {
	const links = await Promise.all(items.map(({ url }) => realLink(url, signal)));
	return items.flatMap((item, index) => {
		const url = links[index];
		return url ? [{ ...item, url }] : [];
	});
}
