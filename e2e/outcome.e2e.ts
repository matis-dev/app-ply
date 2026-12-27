import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { makePdf } from '../tests/pdf';
import type { Outcome } from '../src/lib/schemas';
import { APP, expect, record, test } from './fixtures';

const applied = (outcomes?: Outcome[]) => ({
	...record,
	status: 'applied' as const,
	appliedAt: '2026-12-21',
	...(outcomes ? { outcomes } : {})
});

const other = {
	...record,
	id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
	createdAt: '2026-12-05T10:00:00.000Z',
	status: 'applied' as const,
	appliedAt: '2026-12-21',
	analysis: { ...record.analysis, company: { name: 'Hafen Labs', summary: 'A small studio.' } }
};

const readStoredOutcomes = (page: Page, id: string) =>
	page.evaluate(async (recordId) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('apply', 1);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(new Error('open failed'));
		});
		const row = await new Promise<{ outcomes?: unknown } | undefined>((resolve) => {
			const req = db.transaction('records', 'readonly').objectStore('records').get(recordId);
			req.onsuccess = () => resolve(req.result as { outcomes?: unknown } | undefined);
		});
		db.close();
		return row?.outcomes;
	}, id);

test('an application marked before this story waits for a reply, and outcomes update both page and list via keyboard', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({ records: [applied()] });
	await page.goto(`#/records/${record.id}`);

	const listItem = page.getByRole('link', { name: 'Nordlicht' });
	const aside = page.locator('aside');
	await expect(listItem).toContainText('Waiting for a reply');
	await expect(listItem).toContainText('Applied Dec 21, 2026');
	await expect(aside).toContainText('Waiting for a reply');
	await expect(aside).toContainText('You applied on Dec 21, 2026.');
	await expect(aside).not.toContainText('Nothing is left to do here.');

	// Keyboard only: choose Interview, set Jan 10, 2027, submit with Enter in the date field.
	const typeSelect = page.getByLabel('What happened?');
	const dateInput = page.getByLabel('Date');
	await expect(dateInput).toHaveValue('2026-12-21');
	await typeSelect.focus();
	await page.keyboard.press('ArrowDown');
	await expect(typeSelect).toHaveValue('interview');
	await page.keyboard.press('Tab');
	await expect(dateInput).toBeFocused();
	await dateInput.fill('2027-01-10');
	await page.keyboard.press('Enter');

	await expect(page.getByRole('heading', { name: 'Outcome' })).toBeFocused();
	await expect(page.getByRole('status')).toHaveText('Outcome saved.');
	await expect(typeSelect).toHaveValue('');
	await expect(dateInput).toHaveValue('2026-12-21');
	await expect(listItem).toContainText('Interview on Jan 10, 2027');
	await expect(aside).toContainText('Interview on Jan 10, 2027');
	await expect(aside).not.toContainText('Nothing is left to do here.');

	await page.reload();
	await expect(listItem).toContainText('Interview on Jan 10, 2027');
	await expect(aside).toContainText('Interview on Jan 10, 2027');

	// Record a rejection today, before the future interview: it counts as latest and closes the application.
	await typeSelect.selectOption('rejected');
	await page.getByRole('button', { name: 'Save outcome' }).click();
	await expect(page.getByRole('heading', { name: 'Outcome' })).toBeFocused();
	await expect(page.getByRole('status')).toHaveText('Outcome saved.');
	await expect(listItem).toContainText('Rejected on Dec 21, 2026');
	await expect(aside).toContainText('Rejected on Dec 21, 2026');
	await expect(aside).toContainText('Interview on Jan 10, 2027');
	await expect(aside).toContainText('Nothing is left to do here.');

	// Record a forgotten earlier interview: the rejection still counts in the list.
	await typeSelect.selectOption('interview');
	await dateInput.fill('2026-12-18');
	await page.getByRole('button', { name: 'Save outcome' }).click();
	await expect(listItem).toContainText('Rejected on Dec 21, 2026');
	await expect(aside).toContainText('Interview on Dec 18, 2026');

	// Remove the forgotten interview, then the rejection: the January interview counts again.
	await page.getByRole('button', { name: 'Remove Interview on Dec 18, 2026' }).click();
	await expect(page.getByRole('heading', { name: 'Outcome' })).toBeFocused();
	await expect(page.getByRole('status')).toHaveText('Outcome removed.');

	await page.getByRole('button', { name: 'Remove Rejected on Dec 21, 2026' }).click();
	await expect(page.getByRole('heading', { name: 'Outcome' })).toBeFocused();
	await expect(page.getByRole('status')).toHaveText('Outcome removed.');
	await expect(listItem).toContainText('Interview on Jan 10, 2027');
	await expect(aside).not.toContainText('Nothing is left to do here.');

	// Remove the remaining interview: back to waiting for a reply.
	await page.getByRole('button', { name: 'Remove Interview on Jan 10, 2027' }).click();
	await expect(listItem).toContainText('Waiting for a reply');
	await expect(aside).toContainText('Waiting for a reply');
});

test('refuses missing choice, missing date, and future rejection via browser validation', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({ records: [applied()] });
	await page.goto(`#/records/${record.id}`);

	const typeSelect = page.getByLabel('What happened?');
	const dateInput = page.getByLabel('Date');
	const save = page.getByRole('button', { name: 'Save outcome' });

	// 1. No choice.
	await save.click();
	expect(await typeSelect.evaluate((el: HTMLSelectElement) => el.validity.valueMissing)).toBe(true);
	expect(await readStoredOutcomes(page, record.id)).toBeUndefined();

	// 2. No date.
	await typeSelect.selectOption('rejected');
	await dateInput.fill('');
	await save.click();
	expect(await dateInput.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
	expect(await readStoredOutcomes(page, record.id)).toBeUndefined();

	// 3. Rejection dated tomorrow.
	await dateInput.fill('2026-12-22');
	await save.click();
	expect(await dateInput.evaluate((el: HTMLInputElement) => el.validity.rangeOverflow)).toBe(true);
	expect(await readStoredOutcomes(page, record.id)).toBeUndefined();
	await expect(page.locator('aside')).toContainText('Waiting for a reply');
});

test('shows no outcome section for an application that is not marked as applied', async ({
	page,
	seed
}) => {
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByRole('heading', { name: 'Next step' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Outcome' })).toHaveCount(0);
});

test('undo asks with the right sentences for outcomes, files, both, or neither', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	const sentPdf = makePdf(['Letter']);

	// 1. Outcomes only: Escape returns focus, confirm clears outcomes, re-marking waits for a reply.
	await seed({ records: [applied([{ type: 'interview', date: '2027-01-10' }])] });
	await page.goto(`#/records/${record.id}`);
	const undoButton = page.getByRole('button', { name: 'I have not applied yet' });
	await undoButton.focus();
	await page.keyboard.press('Enter');
	const dialog = page.getByRole('dialog');
	await expect(dialog).toContainText('The recorded outcomes are deleted.');
	await expect(dialog).toContainText('This cannot be undone. Your texts stay.');
	await expect(dialog).not.toContainText('saved PDF files');
	await expect(page.getByRole('button', { name: 'Keep everything' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(undoButton).toBeFocused();
	await expect(page.locator('aside')).toContainText('Interview on Jan 10, 2027');

	await page.keyboard.press('Enter');
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Delete and mark as not applied' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { name: 'Next step' })).toBeFocused();
	await expect(page.getByRole('status')).toHaveText('No longer marked as applied.');
	await expect(page.getByRole('heading', { name: 'Outcome' })).toHaveCount(0);
	expect(await readStoredOutcomes(page, record.id)).toBeUndefined();

	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.locator('aside')).toContainText('Waiting for a reply');

	// 2. Neither outcomes nor files: no dialog.
	await page.getByRole('button', { name: 'I have not applied yet' }).click();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByRole('status')).toHaveText('No longer marked as applied.');

	// 3. Files only.
	await seed({
		records: [applied()],
		sent: [{ id: record.id, files: [{ type: 'letter', name: 'Alex_Letter.pdf', bytes: sentPdf }] }]
	});
	await page.goto(`#/records/${record.id}`);
	await page.getByRole('button', { name: 'I have not applied yet' }).click();
	await expect(dialog).toContainText('The saved PDF files of this application are deleted.');
	await expect(dialog).not.toContainText('recorded outcomes');
	await page.getByRole('button', { name: 'Keep everything' }).click();

	// 4. Both files and outcomes.
	await seed({
		records: [applied([{ type: 'offer', date: '2026-12-21' }])],
		sent: [{ id: record.id, files: [{ type: 'letter', name: 'Alex_Letter.pdf', bytes: sentPdf }] }]
	});
	await page.goto(`#/records/${record.id}`);
	await page.getByRole('button', { name: 'I have not applied yet' }).click();
	await expect(dialog).toContainText('The saved PDF files of this application are deleted.');
	await expect(dialog).toContainText('The recorded outcomes are deleted.');
	await expect(dialog).toContainText('This cannot be undone. Your texts stay.');
	await page.getByRole('button', { name: 'Delete and mark as not applied' }).click();
	await expect(page.getByRole('status')).toHaveText('No longer marked as applied.');
	expect(await readStoredOutcomes(page, record.id)).toBeUndefined();
});

test('two tabs keep both outcomes, refuse saving after undo, and ask before deleting an outcome from the other tab', async ({
	page,
	context,
	seed
}) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({ records: [applied()] });
	await page.goto(`#/records/${record.id}`);

	const tab = await context.newPage();
	await tab.clock.setFixedTime('2026-12-21T10:00:00Z');
	await tab.goto(`${APP}#/records/${record.id}`);

	// 1. Outcome recorded in tab 2 is kept when tab 1 records another without reloading first.
	await tab.getByLabel('What happened?').selectOption('interview');
	await tab.getByLabel('Date').fill('2027-01-10');
	await tab.getByRole('button', { name: 'Save outcome' }).click();
	await expect(tab.getByRole('status')).toHaveText('Outcome saved.');

	await page.getByLabel('What happened?').selectOption('rejected');
	await page.getByRole('button', { name: 'Save outcome' }).click();
	await expect(page.locator('aside')).toContainText('Rejected on Dec 21, 2026');
	await expect(page.locator('aside')).toContainText('Interview on Jan 10, 2027');

	// 2. Undo in tab 2, then saving in tab 1 stores nothing and moves focus to Next step.
	await tab.getByRole('button', { name: 'I have not applied yet' }).click();
	await tab.getByRole('button', { name: 'Delete and mark as not applied' }).click();
	await expect(tab.getByRole('status')).toHaveText('No longer marked as applied.');

	await page.getByLabel('What happened?').selectOption('withdrawn');
	await page.getByRole('button', { name: 'Save outcome' }).click();
	await expect(page.getByRole('heading', { name: 'Next step' })).toBeFocused();
	await expect(page.getByRole('heading', { name: 'Outcome' })).toHaveCount(0);
	expect(await readStoredOutcomes(page, record.id)).toBeUndefined();

	// 3. Outcome recorded in tab 2 after tab 1 loaded is not deleted without asking.
	await tab.getByRole('button', { name: 'Mark as applied' }).click();
	await page.reload();
	await expect(page.locator('aside')).toContainText('Waiting for a reply');

	await tab.getByLabel('What happened?').selectOption('interview');
	await tab.getByLabel('Date').fill('2027-01-10');
	await tab.getByRole('button', { name: 'Save outcome' }).click();
	await expect(tab.getByRole('status')).toHaveText('Outcome saved.');

	await page.getByRole('button', { name: 'I have not applied yet' }).click();
	await expect(page.getByRole('dialog')).toContainText('The recorded outcomes are deleted.');
	await expect(page.getByRole('button', { name: 'Keep everything' })).toBeFocused();
	await page.getByRole('button', { name: 'Keep everything' }).click();
	await expect(page.locator('aside')).toContainText('Interview on Jan 10, 2027');

	// 4. An outcome replaced in tab 2 leaves the same number of them, and tab 1 still shows the new one.
	await tab.getByRole('button', { name: 'Remove Interview on Jan 10, 2027' }).click();
	await expect(tab.getByRole('status')).toHaveText('Outcome removed.');
	await tab.getByLabel('What happened?').selectOption('offer');
	await tab.getByRole('button', { name: 'Save outcome' }).click();
	await expect(tab.getByRole('status')).toHaveText('Outcome saved.');

	await page.getByRole('button', { name: 'I have not applied yet' }).click();
	await page.getByRole('button', { name: 'Keep everything' }).click();
	await expect(page.locator('aside')).toContainText('Offer on Dec 21, 2026');
	await expect(page.locator('aside')).not.toContainText('Interview on Jan 10, 2027');
	await tab.close();
});

test('keeps the form values and focuses the error when storage is full', async ({ page, seed }) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({ records: [applied()] });
	await page.goto(`#/records/${record.id}`);

	await page.evaluate(() => {
		const put = Reflect.get(IDBObjectStore.prototype, 'put') as (
			this: IDBObjectStore,
			value: unknown,
			key?: IDBValidKey
		) => IDBRequest<IDBValidKey>;
		IDBObjectStore.prototype.put = function (value: unknown, key) {
			if (this.name === 'records') throw new DOMException('full', 'QuotaExceededError');
			return put.call(this, value, key);
		};
	});

	const typeSelect = page.getByLabel('What happened?');
	const dateInput = page.getByLabel('Date');
	await typeSelect.selectOption('interview');
	await dateInput.fill('2027-01-10');
	await page.getByRole('button', { name: 'Save outcome' }).click();

	await expect(page.locator('.problem')).toContainText('could not save or read');
	await expect(page.locator('.problem')).toBeFocused();
	await expect(typeSelect).toHaveValue('interview');
	await expect(dateInput).toHaveValue('2027-01-10');
	await expect(page.locator('aside')).toContainText('Waiting for a reply');
});

test('switching applications resets a half-filled outcome form', async ({ page, seed }) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({ records: [applied(), other] });
	await page.goto(`#/records/${record.id}`);

	await page.getByLabel('What happened?').selectOption('offer');
	await page.getByLabel('Date').fill('2026-12-19');
	await page.getByRole('link', { name: 'Hafen Labs' }).click();
	await expect(page).toHaveURL(`#/records/${other.id}`);
	await expect(page.getByLabel('What happened?')).toHaveValue('');
	await expect(page.getByLabel('Date')).toHaveValue('2026-12-21');
});

test('a backup restored in an empty browser brings the outcomes back', async ({
	page,
	seed,
	otherPage: empty
}) => {
	const outcomes: Outcome[] = [
		{ type: 'interview', date: '2027-01-10' },
		{ type: 'rejected', date: '2026-12-21' }
	];
	await seed({ records: [applied(outcomes)] });
	await page.goto('#/settings');
	const waiting = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download backup' }).click();
	const content = await readFile(await (await waiting).path(), 'utf8');

	await empty.goto('#/setup');
	await empty.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve) => {
			const request = indexedDB.open('apply', 1);
			request.onsuccess = () => resolve(request.result);
		});
		const write = db.transaction('settings', 'readwrite');
		write
			.objectStore('settings')
			.put({ provider: 'claude', model: 'haiku', effort: 'low' }, 'current');
		await new Promise((resolve) => (write.oncomplete = resolve));
		db.close();
	});
	await empty.goto('#/settings');
	await empty.getByLabel('Restore from a backup file').setInputFiles({
		name: 'backup.json',
		mimeType: 'application/json',
		buffer: Buffer.from(content)
	});
	await empty.getByRole('button', { name: 'Replace with backup' }).click();
	await expect(empty.getByRole('status')).toHaveText('Backup restored.');
	await expect(empty.getByRole('link', { name: 'Nordlicht' })).toContainText(
		'Rejected on Dec 21, 2026'
	);
	await expect(empty.locator('aside')).toContainText('Interview on Jan 10, 2027');
	await expect(empty.locator('aside')).toContainText('Rejected on Dec 21, 2026');
});

test('fits a 360 px screen without sideways scrolling', async ({ page, seed }) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await page.setViewportSize({ width: 360, height: 740 });
	await seed({
		records: [
			applied([
				{ type: 'interview', date: '2027-01-10' },
				{ type: 'rejected', date: '2026-12-21' }
			])
		]
	});
	await page.goto(`#/records/${record.id}`);
	await expect(page.locator('aside')).toContainText('Rejected on Dec 21, 2026');
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('visual and axe: outcomes', async ({ page, seed, inspect }) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({
		records: [
			applied([
				{ type: 'interview', date: '2027-01-10' },
				{ type: 'rejected', date: '2026-12-21' }
			])
		]
	});
	await page.goto(`#/records/${record.id}`);
	await expect(page.locator('aside')).toContainText('Rejected on Dec 21, 2026');
	await expect(page.locator('aside')).toContainText('Interview on Jan 10, 2027');
	await inspect('records-outcome');
});
