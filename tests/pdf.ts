import { decodePDFRawStream, PDFDocument, PDFRawStream } from '@cantoo/pdf-lib';

/** Everything a PDF holds, with its streams decoded, so that nothing can hide in one. */
export async function contentOf(pdf: Uint8Array) {
	const { context } = await PDFDocument.load(pdf, { updateMetadata: false });
	return context
		.enumerateIndirectObjects()
		.map(([, object]) =>
			object instanceof PDFRawStream
				? `${object.dict.toString()}\n${Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')}`
				: object.toString()
		)
		.join('\n');
}

/** Numbers the objects from 1 and writes them as a PDF. The first one is the catalog. */
function fromObjects(objects: string[]) {
	let pdf = '%PDF-1.7\n';
	const offsets = objects.map((object, index) => {
		const offset = pdf.length;
		pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
		return offset;
	});
	const table = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
	const size = objects.length + 1;
	const start = pdf.length;
	pdf += `xref\n0 ${size}\n0000000000 65535 f \n${table}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
	return Buffer.from(pdf, 'latin1');
}
const stream = (content: string, entries = '') =>
	`<< ${entries} /Length ${content.length} >>\nstream\n${content}\nendstream`;
const FONT = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

/** A PDF with one page for each list of lines. */
export function makePages(pages: string[][]) {
	const kids = pages.map((_, index) => `${4 + 2 * index} 0 R`).join(' ');
	return fromObjects([
		'<< /Type /Catalog /Pages 2 0 R >>',
		`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
		FONT,
		...pages.flatMap((lines, index) => {
			const draw = lines.map((line) => `(${line}) Tj 0 -20 Td`).join(' ');
			return [
				`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${5 + 2 * index} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
				stream(lines.length ? `BT /F1 12 Tf 50 700 Td ${draw} ET` : '')
			];
		})
	]);
}

/** A minimal one-page PDF with the given lines, or with no text layer at all. */
export const makePdf = (lines: string[]) => makePages([lines]);

/** What must never reach a joined file: words from the file below, and what makes them work. */
export const HARMFUL =
	'SECRETSCRIPT SECRETPAYLOAD SECRETMETA evil.exe JavaScript Launch EmbeddedFile Filespec'.split(
		' '
	);

/**
 * One page with a script in every place that can hold one, a link that starts a program, and an
 * embedded file reached in every way. It also shows a signature, a ticked box, and a hidden stamp.
 * The page is turned and inherits its size, and one font has the name of an action. Some scripts and
 * files are listed as fonts or pictures, or under names that mean nothing.
 */
export const makeHostilePdf = () =>
	fromObjects([
		'<< /Type /Catalog /Pages 2 0 R /OpenAction 6 0 R /AA << /WC 6 0 R >> /Names << /JavaScript << /Names [(x) 6 0 R] >> /EmbeddedFiles << /Names [(evil.exe) 7 0 R] >> >> /AcroForm << /Fields [9 0 R] >> /AF [7 0 R] >>',
		'<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 595 842] /Rotate 90 /Resources << /Font << /A 5 0 R /B << /S /JavaScript /JS (SECRETSCRIPT) >> >> /XObject << /Im1 12 0 R /Im2 7 0 R /Im3 20 0 R >> /ProcSet [/PDF 6 0 R] /Properties << /MC0 7 0 R >> /Odd1 6 0 R /Odd2 21 0 R >> >>',
		'<< /Type /Page /Parent 2 0 R /Contents 4 0 R /AA << /O 6 0 R >> /AF [7 0 R] /Metadata 13 0 R /PieceInfo << /X << /Private 7 0 R >> >> /Annots [9 0 R 10 0 R 11 0 R 14 0 R 15 0 R 18 0 R 19 0 R null] >>',
		stream('BT /A 24 Tf 60 700 Td (Certificate text) Tj ET /Im1 Do'),
		FONT,
		'<< /S /JavaScript /JS (SECRETSCRIPT) >>',
		'<< /Type /Filespec /F (evil.exe) /EF << /F 8 0 R >> >>',
		stream('SECRETPAYLOAD', '/Type /EmbeddedFile'),
		'<< /Type /Annot /Subtype /Widget /FT /Sig /T (sig) /Rect [300 100 500 160] /F 4 /P 3 0 R /AP << /N 16 0 R >> /AA << /E 6 0 R >> /A 6 0 R >>',
		'<< /Type /Annot /Subtype /Link /Rect [60 690 260 720] /A << /S /Launch /F (evil.exe) >> >>',
		'<< /Type /Annot /Subtype /FileAttachment /Rect [10 10 30 30] /FS 7 0 R /AP << /N 16 0 R >> >>',
		stream(
			'0 0 1 rg 0 0 50 50 re f',
			'/Type /XObject /Subtype /Form /BBox [0 0 100 100] /AF [7 0 R] /Metadata 13 0 R /PieceInfo << /X 7 0 R >> /Resources << /Properties << /MC1 7 0 R >> >>'
		),
		stream('<x>SECRETMETA</x>', '/Type /Metadata /Subtype /XML'),
		'<< /Type /Annot /Subtype /Stamp /Rect [100 300 200 350] /F 2 /AP << /N 17 0 R >> >>',
		'<< /Type /Annot /Subtype /Widget /FT /Btn /Rect [100 400 140 440] /F 4 /AS /On /AP << /N << /On 12 0 R /Off 17 0 R >> >> >>',
		stream(
			'BT /A 14 Tf 10 20 Td (Signed by Ada) Tj ET',
			'/Type /XObject /Subtype /Form /BBox [0 0 200 60] /A 6 0 R /AA << /E 6 0 R >> /Resources << /Font << /A 5 0 R >> >>'
		),
		stream('BT ET %HIDDENLOOK', '/Type /XObject /Subtype /Form /BBox [0 0 9 9]'),
		'<< /Type /Annot /Subtype /Text /Rect [0 0 9 9] >>',
		'<< /Type /Annot /Subtype /Widget /FT /Btn /Rect [0 0 9 9] /AP << /N << /On 17 0 R >> >> >>',
		'<< /F (evil.exe) /EF << /F 21 0 R >> >>',
		stream('SECRETPAYLOAD')
	]);
