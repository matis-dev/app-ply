import { expect, it } from 'vitest';
import { fileName, formatDate, formatDay, siteOf, today } from './format';

it('writes the date in the interface language', () => {
	expect(formatDate('2026-12-01T10:00:00.000Z')).toBe('Dec 1, 2026');
});

it.each([
	['https://www.nordlicht.example/about', 'nordlicht.example'],
	['https://bank.example@evil.example/www.', 'evil.example']
])('names the site that %s really leads to', (url, site) => {
	expect(siteOf(url)).toBe(site);
});

it.each([
	[['Alex Müller', 'Anschreiben', 'Nordlicht GmbH'], 'Alex-Mueller_Anschreiben_Nordlicht-GmbH.pdf'],
	[['ACME / ../../etc', 'x\r\n"y'], 'ACME-etc_x-y.pdf'],
	[['Łódź Öl & Groß', ''], 'Lodz-Oel-Gross.pdf'],
	[['x'.repeat(80)], `${'x'.repeat(50)}.pdf`]
])('makes a safe file name from %j', (parts, expected) => {
	expect(fileName(parts, 'pdf')).toBe(expected);
});

it('writes a day without shifting it, and knows today', () => {
	expect(formatDay('2026-12-20')).toBe('Dec 20, 2026');
	expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
