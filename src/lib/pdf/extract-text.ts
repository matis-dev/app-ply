import type { getDocument } from 'pdfjs-dist';
import { fail, type Result } from '../errors';
import { SOURCE_MAX } from '../schemas';

export const PDF_MAX_BYTES = 10 * 1024 * 1024;

/** Text only. pdf.js runs no scripts here, and the file never leaves the browser. */
export async function extractText(file: Blob, open: typeof getDocument): Promise<Result<string>> {
	if (file.size > PDF_MAX_BYTES) return fail('pdf-too-large');
	const task = open({ data: new Uint8Array(await file.arrayBuffer()) });
	try {
		const pdf = await task.promise;
		const pages: string[] = [];
		for (let number = 1; number <= pdf.numPages; number++) {
			const { items } = await (await pdf.getPage(number)).getTextContent();
			pages.push(
				items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('')
			);
		}
		const text = pages.join('\n\n').trim().slice(0, SOURCE_MAX);
		return text ? { ok: true, data: text } : fail('pdf-no-text');
	} catch {
		return fail('pdf-unreadable');
	} finally {
		await task.destroy();
	}
}
