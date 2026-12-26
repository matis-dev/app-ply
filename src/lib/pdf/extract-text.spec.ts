import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { makePdf } from '../../../tests/pdf.ts';
import { PDF_MAX_BYTES } from '../schemas';
import { extractText } from './extract-text';

const open = getDocument;
const file = (content: BlobPart) => new Blob([content], { type: 'application/pdf' });

describe('extractText', () => {
	it('reads the lines of a PDF', async () => {
		const result = await extractText(file(makePdf(['Ada Example', 'TypeScript'])), open);
		expect(result).toEqual({ ok: true, data: 'Ada Example\nTypeScript' });
	});
	it('says so when the PDF has no text layer', async () => {
		expect(await extractText(file(makePdf([])), open)).toEqual({ ok: false, code: 'pdf-no-text' });
	});
	it('refuses a file that is not a PDF', async () => {
		expect(await extractText(file('hello'), open)).toEqual({ ok: false, code: 'pdf-unreadable' });
	});
	it('refuses an oversized file without opening it', async () => {
		const huge = { size: PDF_MAX_BYTES + 1 } as Blob;
		expect(await extractText(huge, open)).toEqual({ ok: false, code: 'pdf-too-large' });
	});
	it('leaves out marked-content items, which carry no text', async () => {
		const page = {
			getTextContent: () =>
				Promise.resolve({ items: [{ type: 'beginMarkedContent' }, { str: 'A', hasEOL: false }] })
		};
		const task = {
			promise: Promise.resolve({ numPages: 1, getPage: () => Promise.resolve(page) }),
			destroy: () => Promise.resolve()
		};
		const stub = (() => task) as unknown as typeof open;
		expect(await extractText(file('x'), stub)).toEqual({ ok: true, data: 'A' });
	});
});
