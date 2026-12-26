import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { contentOf, HARMFUL, makeHostilePdf, makePages, makePdf } from '../../../tests/pdf.ts';
import { PDF_MAX_BYTES } from '../schemas';
import { joinCertificates, readCertificate } from './certificates';

const file = (content: Uint8Array | string, name = 'Zeugnis.pdf') =>
	new File([typeof content === 'string' ? content : new Uint8Array(content)], name);
const printed = (content: Uint8Array) => new Blob([new Uint8Array(content)]);

async function join(pdf: Uint8Array, files: Uint8Array[]) {
	const joined = await joinCertificates(printed(pdf), files);
	if (!joined.ok) throw new Error(joined.code);
	expect(joined.data.type).toBe('application/pdf');
	return new Uint8Array(await joined.data.arrayBuffer());
}
async function textsOf(bytes: Uint8Array) {
	const task = getDocument({ data: new Uint8Array(bytes) });
	const pdf = await task.promise;
	const texts: string[] = [];
	for (let number = 1; number <= pdf.numPages; number++) {
		const { items } = await (await pdf.getPage(number)).getTextContent();
		texts.push(items.map((item) => ('str' in item ? item.str : '')).join(''));
	}
	await task.destroy();
	return texts;
}

describe('readCertificate', () => {
	it('gives the name, the number of pages, and the file as it is', async () => {
		const bytes = new Uint8Array(makePages([['one'], ['two']]));
		expect(await readCertificate(file(bytes))).toEqual({
			ok: true,
			data: { name: 'Zeugnis', pages: 2, bytes }
		});
	});
	it.each([
		['Master of Science.PDF', 'Master of Science'],
		['.pdf', '.pdf'],
		['v1.pdf.pdf', 'v1.pdf'],
		[`${'x'.repeat(400)}.pdf`, 'x'.repeat(300)]
	])('names %s', async (name, expected) => {
		const result = await readCertificate(file(makePdf(['x']), name));
		expect(result.ok && result.data.name).toBe(expected);
	});
	it.each([
		['a text file', 'hello'],
		['an empty file', ''],
		[
			'a file with a damaged part',
			makePdf(['x']).toString('latin1').replace('/Contents 5 0 R', '/Contents <<')
		],
		['a PDF without pages', makePages([])]
	])('refuses %s', async (_name, content) => {
		expect(await readCertificate(file(content))).toEqual({
			ok: false,
			code: 'certificate-unreadable'
		});
	});
	it('refuses a file that was cut off, wherever that is', async () => {
		const whole = makePages([['one'], ['two']]);
		const accepted = [];
		for (let length = 0; length < whole.length; length += 7)
			if ((await readCertificate(file(whole.subarray(0, length)))).ok) accepted.push(length);
		expect(accepted).toEqual([]);
	});
	it.each(['open', 'changes'])('refuses a PDF with a password: protected-%s', async (kind) => {
		const bytes = readFileSync(`tests/protected-${kind}.pdf`);
		expect(await readCertificate(file(bytes))).toEqual({
			ok: false,
			code: 'certificate-protected'
		});
	});
	it('refuses an oversized file without opening it', async () => {
		const huge = { size: PDF_MAX_BYTES + 1 } as File;
		expect(await readCertificate(huge)).toEqual({ ok: false, code: 'certificate-too-large' });
	});
});

describe('joinCertificates', () => {
	it('puts the files behind the printed pages, in the given order', async () => {
		const files = [makePages([['b1'], ['b2']]), makePdf(['a'])];
		expect(await textsOf(await join(makePages([['letter'], ['cv']]), files))).toEqual([
			...['letter', 'cv', 'b1', 'b2', 'a']
		]);
		expect(await textsOf(await join(makePdf(['letter']), []))).toEqual(['letter']);
	});
	it('keeps the title of the printed file', async () => {
		const letter = await PDFDocument.create();
		letter.addPage();
		letter.setTitle('Bewerbung - Ada');
		const joined = await PDFDocument.load(await join(await letter.save(), [makePdf(['x'])]));
		expect(joined.getTitle()).toBe('Bewerbung - Ada');
	});
	it('gives no file at all when one of them cannot be added', async () => {
		const files = [makePdf(['fine']), new Uint8Array([1, 2, 3])];
		expect(await joinCertificates(printed(makePdf(['letter'])), files)).toEqual({
			ok: false,
			code: 'certificates-not-joined'
		});
	});
	it('lets no script, program link, or embedded file through', async () => {
		// The same search finds all of it when the pages are joined without cleaning.
		const careless = await PDFDocument.load(makePdf(['letter']));
		const source = await PDFDocument.load(makeHostilePdf());
		careless.addPage((await careless.copyPages(source, [0]))[0]);
		const before = await contentOf(await careless.save());
		expect(HARMFUL.filter((word) => !before.includes(word))).toEqual([]);

		const after = await contentOf(await join(makePdf(['letter']), [makeHostilePdf()]));
		expect(HARMFUL.filter((word) => after.includes(word))).toEqual([]);
		expect(after).not.toMatch(/\/(AA|JS|EF|AF|AcroForm|OpenAction|Properties)\b/);
	});
	it('keeps fonts that are named like a script, an action, or a file', async () => {
		const source = await PDFDocument.create();
		const font = await source.embedFont('Helvetica');
		const { node } = source.addPage();
		const fontNames = ['S', 'JS', 'F', 'UF', 'EF', 'Type'];
		for (const name of fontNames) node.setFontDictionary(PDFName.of(name), font.ref);
		const content = await contentOf(await join(makePdf(['letter']), [await source.save()]));
		for (const name of fontNames) expect(content).toMatch(new RegExp(`/${name} \\d+ 0 R`));
	});
	it('keeps what is visible: text, a signature, and a ticked box', async () => {
		const joined = await join(makePdf(['letter']), [makeHostilePdf()]);
		expect((await textsOf(joined))[1]).toBe('Certificate text');
		const task = getDocument({ data: new Uint8Array(joined) });
		const page = await (await task.promise).getPage(2);
		expect([page.rotate, page.view]).toEqual([90, [0, 0, 595, 842]]);
		const stamps = (await page.getAnnotations()) as { subtype: string; rect: number[] }[];
		expect(stamps.map(({ subtype, rect }) => [subtype, rect])).toEqual([
			['Stamp', [300, 100, 500, 160]],
			['Stamp', [100, 400, 140, 440]]
		]);
		await task.destroy();
		const content = await contentOf(joined);
		expect(content).toContain('Signed by Ada');
		expect(content).not.toContain('HIDDENLOOK');
	});
});
