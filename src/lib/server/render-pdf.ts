import { render } from 'svelte/server';
import PrintPage from '../documents/PrintPage.svelte';
import { fail, type Result } from '../errors';
import ibmPlexSansLatinExt from '../fonts/ibm-plex-sans-latin-ext.woff2?inline';
import ibmPlexSansLatin from '../fonts/ibm-plex-sans-latin.woff2?inline';
import robotoLatinExt from '../fonts/roboto-condensed-latin-ext.woff2?inline';
import robotoLatin from '../fonts/roboto-condensed-latin.woff2?inline';
import sourceSerifLatinExt from '../fonts/source-serif-4-latin-ext.woff2?inline';
import sourceSerifLatin from '../fonts/source-serif-4-latin.woff2?inline';
import type { DocumentPageData } from '../schemas';
import { templates, type FontId } from '../templates';
import { runCli } from './cli/run-cli';

const PRINT_TIMEOUT_MS = 60_000;
const PDF_MAX = 20_000_000;
const BROWSERS = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];

/** Only what is embedded in the page may load: no scripts, no network, no local files. */
const POLICY = "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'";

const EXTENDED =
	'unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+20A0-20AB';
const face = (family: string, weight: string, source: string, range = '') =>
	`@font-face{font-family:'${family}';font-weight:${weight};src:url(${source}) format('woff2');${range}}`;
const pair = (family: string, weight: string, latin: string, extended: string) =>
	face(family, weight, latin) + face(family, weight, extended, EXTENDED);

const fontFaces: Record<FontId, string> = {
	roboto: pair('Roboto Condensed', '300 700', robotoLatin, robotoLatinExt),
	serif: pair('Source Serif 4', '600 700', sourceSerifLatin, sourceSerifLatinExt),
	sans: pair('IBM Plex Sans', '400 700', ibmPlexSansLatin, ibmPlexSansLatinExt)
};

/** Svelte escapes every value, so text from the AI or a posting stays text. */
export function printHtml(pages: DocumentPageData[]): string {
	const { head, body } = render(PrintPage, { props: { pages } });
	const fonts = [...new Set(pages.flatMap((page) => templates[page.template].fonts))]
		.map((font) => fontFaces[font])
		.join('');
	return `<!doctype html>
<html lang="${pages[0].language}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<style>${fonts}@page{size:A4;margin:0}body{margin:0}</style>
${head}
</head>
<body>${body}</body>
</html>`;
}

/** Why each flag is here: docs/spikes/pdf.md. The browser's sandbox must stay on. */
export const PRINT_ARGS = [
	'--headless',
	'--disable-gpu',
	'--no-first-run',
	'--no-default-browser-check',
	'--disable-extensions',
	'--disable-sync',
	'--disable-background-networking',
	'--user-data-dir=profile',
	'--no-pdf-header-footer',
	'--print-to-pdf=page.pdf',
	'page.html'
];

/** Only a CV that may be longer has more than one page. */
const isComplete = (pdf: Buffer, pages: DocumentPageData[]) => {
	const text = pdf.toString('latin1');
	const count = text.match(/\/Type\s*\/Page\b/g)?.length ?? 0;
	const longer = pages.some((page) => page.type === 'cv' && page.length === 'more');
	return text.startsWith('%PDF-') && (longer ? count >= pages.length : count === pages.length);
};

export async function renderPdf(
	pages: DocumentPageData[],
	signal: AbortSignal,
	browsers = BROWSERS
): Promise<Result<Buffer>> {
	const files = { 'page.html': printHtml(pages) };
	for (const browser of browsers) {
		const run = await runCli(browser, PRINT_ARGS, {
			files,
			outputFile: 'page.pdf',
			signal,
			timeoutMs: PRINT_TIMEOUT_MS,
			maxBytes: PDF_MAX
		});
		if (!run.ok && run.code === 'not-installed') continue;
		if (!run.ok) return run.code === 'cancelled' ? run : fail('render-failed');
		const { file } = run.data;
		return file && isComplete(file, pages) ? { ok: true, data: file } : fail('render-failed');
	}
	return fail('chrome-missing');
}
