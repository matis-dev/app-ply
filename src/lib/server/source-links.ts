import { httpUrl, type Research } from '../schemas';

/** Gemini's search names its sources only through this redirect. */
const REDIRECTS = 'https://vertexaisearch.cloud.google.com';
const TIMEOUT_MS = 5000;

/**
 * Reads where the redirect leads without going there. Nothing comes back when it leads nowhere: the
 * AI sometimes miscopies one, and a source that cannot be opened proves nothing.
 */
async function realLink(url: string, signal: AbortSignal) {
	if (new URL(url).origin !== REDIRECTS) return url;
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
export async function withRealLinks({ findings }: Research, signal: AbortSignal) {
	const links = await Promise.all(findings.map(({ url }) => realLink(url, signal)));
	return {
		findings: findings.flatMap(({ text }, index) => {
			const url = links[index];
			return url ? [{ text, url }] : [];
		})
	};
}
