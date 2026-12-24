import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { facts, letterText, photo } from '../../../tests/samples.ts';
import { fullCv } from '../../../tests/long.ts';
import type { DocumentPageData } from '../schemas';
import { templateIds } from '../templates';
import { PRINT_ARGS, printHtml, renderPdf } from './render-pdf';

const { name, title, contact } = facts;
const letter: DocumentPageData = {
	type: 'letter',
	language: 'de',
	template: 'styled',
	content: { name, title, contact, ...letterText }
};
const cv: DocumentPageData = {
	type: 'cv',
	language: 'en',
	template: 'plain',
	content: fullCv,
	photo
};
const signal = new AbortController().signal;

let folder: string;
/** A stand-in browser: a script that runs in the print folder. */
function browser(script: string) {
	const path = join(folder, 'browser');
	writeFileSync(
		path,
		`#!/bin/sh\necho "$PWD" > ${folder}/cwd\ncp page.html ${folder}/seen.html\n${script}\n`
	);
	chmodSync(path, 0o755);
	return [path];
}
const usedFolder = () => readFileSync(join(folder, 'cwd'), 'utf8').trim();

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), 'app-ply-spec-'));
});
afterEach(() => rmSync(folder, { recursive: true }));

describe('printHtml', () => {
	it.each(templateIds)('prints hostile text as text (%s)', (template) => {
		const attack = '<script>alert(1)</script><img src="file:///etc/passwd" onerror="x()">';
		const hostile = {
			name: attack,
			title: attack,
			greeting: attack,
			body: attack,
			closing: attack
		};
		const html = printHtml([
			{
				...letter,
				template,
				content: {
					...hostile,
					contact: {
						email: attack,
						phone: attack,
						street: attack,
						city: attack,
						linkedin: attack,
						website: attack
					}
				}
			}
		]);
		expect(html).not.toMatch(/<script|<img/i);
		expect(html).toContain('&lt;script');
	});
	it.each(templateIds)('forbids everything that is not embedded in the page (%s)', (template) => {
		const html = printHtml([{ ...cv, template }]);
		expect(html).toContain(
			`content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'"`
		);
		expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<style'));
		const sources = [...html.matchAll(/(?:src="|url\()([^")#]{1,12})/g)].map((match) => match[1]);
		expect(sources.length).toBeGreaterThan(2);
		for (const source of sources) expect(source).toMatch(/^data:/);
	});
	it('embeds only the font families that each template uses', () => {
		const families = (template: (typeof templateIds)[number]) => [
			...new Set(
				[...printHtml([{ ...cv, template }]).matchAll(/@font-face\{font-family:'([^']+)'/g)].map(
					(match) => match[1]
				)
			)
		];
		expect(families('styled')).toEqual(['Roboto Condensed']);
		expect(families('plain')).toEqual(['Roboto Condensed']);
		expect(families('editorial')).toEqual(['Source Serif 4', 'IBM Plex Sans']);
		expect(families('swiss')).toEqual(['IBM Plex Sans']);
		expect(families('brief')).toEqual(['Source Serif 4', 'IBM Plex Sans']);
	});
	it('puts the whole text on the page, in every template and with or without a photo', () => {
		for (const template of templateIds)
			for (const image of [photo, undefined]) {
				const html = printHtml([{ ...cv, template, photo: image }]);
				for (const text of ['Oceanography', 'Dev skills', 'since 2026', fullCv.languages])
					expect(html).toContain(text);
				expect(html.includes('<img')).toBe(image !== undefined);
			}
	});
	it('prints the type as small as the preview needed it', () => {
		expect(printHtml([{ ...letter, scale: 0.94 }])).toContain('--fit: 0.94');
		expect(printHtml([letter])).not.toContain('--fit: ');
	});
	it('leaves out empty contact lines', () => {
		const none = { email: '', phone: '', street: '', city: '', linkedin: '', website: '' };
		const icons = (html: string) => html.match(/viewBox="0 0 24 24"/g)?.length ?? 0;
		const withContact = (details: typeof none) =>
			icons(
				printHtml([
					{
						...letter,
						content: { ...letter.content, contact: details }
					}
				])
			);
		expect(withContact(none)).toBe(0);
		expect(withContact({ ...none, city: 'Berlin' })).toBe(1);
		expect(withContact(contact)).toBe(5);
	});
	it.each([
		['editorial', 'Kontakt'],
		['swiss', 'Kontakt'],
		['brief', '<ul']
	] as const)('leaves out the whole contact block when it is empty (%s)', (template, block) => {
		const none = { email: '', phone: '', street: '', city: '', linkedin: '', website: '' };
		const withContact = (details: typeof none) =>
			printHtml([{ ...letter, template, content: { ...letter.content, contact: details } }]);
		expect(withContact(contact)).toContain(block);
		expect(withContact(none)).not.toContain(block);
	});
	it('puts the letter before the CV, each with its own scale and one page policy', () => {
		const html = printHtml([
			{ ...letter, scale: 0.94 },
			{ ...cv, scale: 0.98 }
		]);
		expect(html.indexOf(letterText.greeting)).toBeLessThan(html.indexOf('Oceanography'));
		expect(html).toContain('--fit: 0.94');
		expect(html).toContain('--fit: 0.98');
		expect(html.match(/Content-Security-Policy/g)).toHaveLength(1);
		expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<style'));
	});
	it('prints hostile text in both documents as text', () => {
		const attack = '<script>alert(1)</script><img src="file:///etc/passwd" onerror="x()">';
		const html = printHtml([
			{ ...letter, content: { ...letter.content, body: attack } },
			{ ...cv, photo: undefined, content: { ...cv.content, summary: attack } }
		]);
		expect(html).not.toMatch(/<script|<img/i);
		expect(html.match(/&lt;script/g)).toHaveLength(2);
	});
	it('embeds each font once when two documents share a template or font', () => {
		for (const pair of [
			[letter, { ...cv, template: 'styled' as const }],
			[
				{ ...letter, template: 'editorial' as const },
				{ ...cv, template: 'swiss' as const }
			]
		]) {
			const faces = [...printHtml(pair).matchAll(/@font-face\{[^}]+\}/g)].map((match) => match[0]);
			expect(faces.length).toBeGreaterThan(0);
			expect(faces).toEqual([...new Set(faces)]);
		}
	});
	it('titles one document by its kind and two as the complete application', () => {
		expect(printHtml([letter])).toContain(`<title>Anschreiben - ${name}</title>`);
		expect(printHtml([cv])).toContain(`<title>CV - ${name}</title>`);
		expect(printHtml([letter, cv])).toContain(`<title>Bewerbung - ${name}</title>`);
		expect(printHtml([{ ...letter, language: 'en' }, cv])).toContain(
			`<title>Application - ${name}</title>`
		);
	});
});

describe('renderPdf', () => {
	const PDF = "printf '%%PDF-1.4 /Type /Page ' > page.pdf";

	it('gives back the PDF and deletes the folder that held the personal data', async () => {
		const result = await renderPdf([letter], signal, browser(PDF));
		expect(result.ok && result.data.toString()).toBe('%PDF-1.4 /Type /Page ');
		expect(readFileSync(join(folder, 'seen.html'), 'utf8')).toContain('Alex Müller');
		expect(existsSync(usedFolder())).toBe(false);
	});
	it('never turns the browser sandbox off or lets the page reach files', () => {
		expect(PRINT_ARGS.join(' ')).not.toMatch(/no-sandbox|disable-web-security|allow-file/);
	});
	it('tries the next browser, and says so when there is none', async () => {
		const missing = join(folder, 'missing');
		expect((await renderPdf([letter], signal, [missing, ...browser(PDF)])).ok).toBe(true);
		expect(await renderPdf([letter], signal, [missing])).toEqual({
			ok: false,
			code: 'chrome-missing'
		});
	});
	it('takes several pages only for a CV that may have them', async () => {
		const pages = (count: number) =>
			browser(`printf '%%PDF-1.4 ${'/Type /Page '.repeat(count)}' > page.pdf`);
		const more: DocumentPageData = { ...cv, length: 'more' };
		expect((await renderPdf([more], signal, pages(3))).ok).toBe(true);
		expect((await renderPdf([more], signal, pages(1))).ok).toBe(true);
		for (const [page, count] of [
			[more, 0],
			[cv, 2],
			[{ ...cv, length: 'one' }, 2]
		] as const)
			expect(await renderPdf([page], signal, pages(count))).toEqual({
				ok: false,
				code: 'render-failed'
			});
	});
	it('checks the page count for two documents', async () => {
		const pages = (count: number) =>
			browser(`printf '%%PDF-1.4 ${'/Type /Page '.repeat(count)}' > page.pdf`);
		const both = [letter, cv];
		const bothMore: DocumentPageData[] = [letter, { ...cv, length: 'more' }];
		expect((await renderPdf(both, signal, pages(2))).ok).toBe(true);
		expect((await renderPdf(bothMore, signal, pages(2))).ok).toBe(true);
		expect((await renderPdf(bothMore, signal, pages(5))).ok).toBe(true);
		for (const [list, count] of [
			[both, 1],
			[both, 3],
			[bothMore, 1]
		] as const)
			expect(await renderPdf(list, signal, pages(count))).toEqual({
				ok: false,
				code: 'render-failed'
			});
	});
	it.each([
		['two pages', "printf '%%PDF-1.4 /Type /Page /Type/Page ' > page.pdf"],
		['no file', 'exit 1'],
		['an empty file', ': > page.pdf'],
		['something that is not a PDF', "printf '<html>/Type /Page ' > page.pdf"],
		['a file over the size limit', 'head -c 21000000 /dev/zero > page.pdf']
	])('refuses %s', async (_, script) => {
		expect(await renderPdf([letter], signal, browser(script))).toEqual({
			ok: false,
			code: 'render-failed'
		});
		expect(existsSync(usedFolder())).toBe(false);
	});
	it('stops the browser and deletes the folder when it is cancelled', async () => {
		const controller = new AbortController();
		setTimeout(() => controller.abort(), 200);
		const result = await renderPdf([letter], controller.signal, browser('exec sleep 30'));
		expect(result).toEqual({ ok: false, code: 'cancelled' });
		expect(existsSync(usedFolder())).toBe(false);
	});
	it('reports a browser that cannot start as a failed print', async () => {
		const path = join(folder, 'not-executable');
		writeFileSync(path, '');
		expect(await renderPdf([letter], signal, [path])).toEqual({
			ok: false,
			code: 'render-failed'
		});
	});
});
