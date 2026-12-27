import { postForPdf } from '../api';
import { fail, type Result } from '../errors';
import { fileName } from '../format';
import {
	PDF_MAX_BYTES,
	type ApplicationRecord,
	type DocumentPageData,
	type SentFile
} from '../schemas';
import { pagesToSend } from './edit';
import { labels } from './labels';
import { measurePage } from './measure';

/**
 * Measures and prints the application's letter and CV in the current language, one after the other.
 * All or nothing: if one page is too long or fails to print, nothing is returned.
 */
export async function makeSentFiles(
	record: ApplicationRecord,
	photo?: string
): Promise<Result<SentFile[]>> {
	const pages = pagesToSend(record, photo);
	const fitted: DocumentPageData[] = [];
	for (const page of pages) {
		const fit = await measurePage(page);
		if (fit.linesTooMany) return fail('copy-too-long');
		fitted.push({ ...page, scale: fit.scale });
	}
	const files: SentFile[] = [];
	for (const page of fitted) {
		const pdf = await postForPdf([page]);
		if (!pdf.ok) return pdf;
		const bytes = new Uint8Array(await pdf.data.arrayBuffer());
		if (!bytes.length || bytes.length > PDF_MAX_BYTES) return fail('render-failed');
		const name = fileName(
			[page.content.name, labels[page.language][page.type], record.analysis.company.name],
			'pdf'
		);
		files.push({ type: page.type, name, bytes });
	}
	return { ok: true, data: files };
}
