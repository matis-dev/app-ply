import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { makePages, makePdf } from '../tests/pdf';
import { APP, expect, test } from './fixtures';

const PATH = '#/profile/certificates';
const pdf = (name: string, buffer: Buffer = makePdf(['x'])) => ({
	name,
	mimeType: 'application/pdf',
	buffer
});
const field = (page: Page) => page.getByLabel('Add a certificate (PDF)');
const names = (page: Page) =>
	page.getByRole('region', { name: 'Certificates' }).locator('li strong');
const seeded = (count: number) =>
	Array.from({ length: count }, (_, index) => ({
		id: `0b0e8f0a-52a7-4c0e-9a55-1f3f1f0fc0${10 + index}`,
		name: ['Arbeitszeugnis', 'Master', 'Sprachkurs'][index] ?? `Certificate ${index}`,
		pdf: makePdf(['x'])
	}));

test('adds certificates, which are still there after a reload', async ({ page, seed, inspect }) => {
	await seed({ cvDetails: true });
	await page.goto('#/profile/person');
	await page.getByRole('link', { name: 'Certificates' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Certificates');
	await expect(page.getByText('No certificates yet.')).toBeVisible();
	await inspect('certificates-empty');

	await field(page).setInputFiles(pdf('Arbeitszeugnis.pdf', makePages([['a'], ['b']])));
	await expect(page.getByRole('status')).toHaveText('Arbeitszeugnis added.');
	await field(page).setInputFiles(pdf('Master of Science.pdf'));
	await expect(page.getByRole('status')).toHaveText('Master of Science added.');
	await expect(field(page)).toHaveValue('');
	await page.reload();
	await expect(names(page)).toHaveText(['Arbeitszeugnis', 'Master of Science']);
	await expect(page.getByText('Number of pages: 2')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Move up Arbeitszeugnis' })).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Move down Master of Science' })).toBeDisabled();
	await inspect('certificates-list');
});

test('says why a file is refused, and stores nothing', async ({ page, seed }) => {
	await seed({ certificates: seeded(1) });
	await page.goto(PATH);
	const refused: [string, Buffer, string][] = [
		['letter.txt', Buffer.from('hello'), 'This file could not be read as a PDF'],
		['cut.pdf', makePages([['a'], ['b']]).subarray(0, 500), 'This file could not be read as a PDF'],
		['open.pdf', readFileSync('tests/protected-open.pdf'), 'protected with a password'],
		['changes.pdf', readFileSync('tests/protected-changes.pdf'), 'protected with a password'],
		['large.pdf', Buffer.alloc(10 * 1024 * 1024 + 1), 'larger than 10 MB']
	];
	for (const [name, buffer, message] of refused) {
		await field(page).setInputFiles(pdf(name, buffer));
		await expect(page.locator('.problem')).toContainText(message);
		await expect(page.locator('.problem')).toBeFocused();
		await expect(names(page)).toHaveText(['Arbeitszeugnis']);
	}
	await field(page).setInputFiles(pdf('Good.pdf'));
	await expect(page.locator('.problem')).toHaveCount(0);
	await page.reload();
	await expect(names(page)).toHaveText(['Arbeitszeugnis', 'Good']);
});

test('refuses one more than there is room for', async ({ page, seed }) => {
	await seed({ certificates: seeded(20) });
	await page.goto(PATH);
	await field(page).setInputFiles(pdf('More.pdf'));
	await expect(page.locator('.problem')).toContainText('There is no room for this certificate.');
	await expect(names(page)).toHaveCount(20);
});

test('moves and removes with the keyboard, and keeps the focus', async ({ page, seed }) => {
	await seed({ certificates: seeded(3) });
	await page.goto(PATH);
	const button = (name: string) => page.getByRole('button', { name, exact: true });
	const status = page.getByRole('status');
	await button('Move up Sprachkurs').focus();
	await page.keyboard.press('Enter');
	await expect(names(page)).toHaveText(['Arbeitszeugnis', 'Sprachkurs', 'Master']);
	await expect(status).toHaveText('Sprachkurs is now number 2 of 3.');
	await expect(button('Move up Sprachkurs')).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(names(page)).toHaveText(['Sprachkurs', 'Arbeitszeugnis', 'Master']);
	await expect(button('Move down Sprachkurs')).toBeFocused();
	await page.keyboard.press('Space');
	await expect(names(page)).toHaveText(['Arbeitszeugnis', 'Sprachkurs', 'Master']);
	await expect(button('Move down Sprachkurs')).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(button('Remove Sprachkurs')).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(status).toHaveText('Sprachkurs removed.');
	await expect(field(page)).toBeFocused();
	await page.reload();
	await expect(names(page)).toHaveText(['Arbeitszeugnis', 'Master']);
});

test('says so when the one to move was removed in another tab', async ({ page, seed, context }) => {
	await seed({ certificates: seeded(3) });
	await page.goto(PATH);
	await expect(names(page)).toHaveCount(3);
	const tab = await context.newPage();
	await tab.goto(`${APP}${PATH}`);
	await tab.getByRole('button', { name: 'Remove Master' }).click();
	await expect(tab.getByRole('status')).toHaveText('Master removed.');
	await tab.close();

	await page.getByRole('button', { name: 'Move up Master' }).click();
	await expect(page.getByRole('status')).toHaveText('Master removed.');
	await expect(names(page)).toHaveText(['Arbeitszeugnis', 'Sprachkurs']);
	await expect(field(page)).toBeFocused();
});

test('a full disk changes nothing', async ({ page, seed }) => {
	await seed({ cvDetails: true, certificates: seeded(1) });
	await page.goto(PATH);
	await page.evaluate(() => {
		const put = Reflect.get(IDBObjectStore.prototype, 'put') as (
			this: IDBObjectStore,
			value: unknown,
			key?: IDBValidKey
		) => IDBRequest<IDBValidKey>;
		IDBObjectStore.prototype.put = function (value: unknown, key) {
			if (value instanceof Uint8Array) throw new DOMException('full', 'QuotaExceededError');
			return put.call(this, value, key);
		};
	});
	await field(page).setInputFiles(pdf('New.pdf'));
	await expect(page.locator('.problem')).toContainText('could not save or read');
	await expect(names(page)).toHaveText(['Arbeitszeugnis']);
	await page.goto('#/profile/person');
	await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Alex Müller');
	await page.goto(PATH);
	await expect(names(page)).toHaveText(['Arbeitszeugnis']);
});

test('a long name fits a phone screen', async ({ page, seed }) => {
	const [first] = seeded(1);
	await seed({ certificates: [{ ...first, name: 'Abschlusszeugnis_'.repeat(12) }] });
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto(PATH);
	await expect(names(page)).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
