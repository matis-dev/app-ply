import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import type { ApplicationRecord } from '../src/lib/schemas';
import { APP, expect, record, test } from './fixtures';

const applied = (change: Partial<ApplicationRecord> = {}): ApplicationRecord => ({
	...record,
	status: 'applied',
	appliedAt: '2026-12-21',
	...change
});

const newerWaiting: ApplicationRecord = {
	...record,
	id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
	createdAt: '2026-12-25T10:00:00.000Z',
	status: 'applied',
	appliedAt: '2026-12-25',
	analysis: { ...record.analysis, company: { name: 'Hafen Labs', summary: 'A small studio.' } }
};

const withInterview: ApplicationRecord = {
	...record,
	id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0003',
	createdAt: '2026-12-10T10:00:00.000Z',
	status: 'applied',
	appliedAt: '2026-12-12',
	outcomes: [{ type: 'interview', date: '2027-01-10' }],
	analysis: { ...record.analysis, company: { name: 'Kiosk Labs', summary: 'Web tooling.' } }
};

const listNames = (page: Page) => page.locator('nav.list li a strong');

const readFollowUpOn = (page: Page, id: string) =>
	page.evaluate(async (recordId) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('apply', 1);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(new Error('open failed'));
		});
		const row = await new Promise<{ followUpOn?: string | null } | undefined>((resolve) => {
			const req = db.transaction('records', 'readonly').objectStore('records').get(recordId);
			req.onsuccess = () => resolve(req.result as { followUpOn?: string | null } | undefined);
		});
		db.close();
		return row?.followUpOn;
	}, id);

test('an application marked before this story waits on Jan 3 and moves to the top on Jan 4', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2027-01-03T10:00:00Z');
	await seed({ records: [newerWaiting, applied()] });

	await page.goto('#/records');
	await expect(page).toHaveURL(`#/records/${newerWaiting.id}`);
	await expect(listNames(page)).toHaveText(['Hafen Labs', 'Nordlicht Software GmbH']);

	await page.goto(`#/records/${record.id}`);
	const listItem = page.getByRole('link', { name: 'Nordlicht' });
	const aside = page.locator('aside');
	await expect(listItem).toContainText('Waiting for a reply');
	await expect(listItem).toContainText('Applied Dec 21, 2026');
	await expect(aside).toContainText('Ask again on Jan 4, 2027 if there is no reply.');
	await expect(aside).not.toContainText('It is time to follow up.');
	await expect(page.getByRole('button', { name: 'I followed up' })).not.toHaveClass(/primary/);

	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	await page.goto('#/records');
	await expect(page).toHaveURL(`#/records/${record.id}`);
	await expect(listNames(page)).toHaveText(['Nordlicht Software GmbH', 'Hafen Labs']);
	await expect(listItem).toContainText('Time to follow up');
	await expect(listItem).toContainText('Applied Dec 21, 2026');
	await expect(aside).toContainText(
		'It is time to follow up. Ask the company, then press "I followed up". If you hear back, record it under Outcome.'
	);
	await expect(aside).toContainText('Follow-up day: Jan 4, 2027.');
	await expect(page.getByRole('button', { name: 'I followed up' })).toHaveClass(/primary/);
});

test('marking as applied with a day three weeks ago moves it to the top and focuses Next step', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	await seed({ records: [newerWaiting, record] });
	await page.goto(`#/records/${record.id}`);
	await expect(listNames(page)).toHaveText(['Hafen Labs', 'Nordlicht Software GmbH']);

	await page.getByLabel('Applied on').fill('2026-12-14');
	await page.getByRole('button', { name: 'Mark as applied' }).click();

	await expect(page).toHaveURL(`#/records/${record.id}`);
	await expect(page.getByRole('heading', { name: 'Next step' })).toBeFocused();
	await expect(listNames(page)).toHaveText(['Nordlicht Software GmbH', 'Hafen Labs']);
	const listItem = page.getByRole('link', { name: 'Nordlicht' });
	await expect(listItem).toHaveAttribute('aria-current', 'page');
	await expect(listItem).toContainText('Time to follow up');
});

test('I followed up via keyboard sets the next day 14 days from today, keeps focus, and restores list order', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	await seed({ records: [newerWaiting, applied()] });
	await page.goto(`#/records/${record.id}`);
	await expect(listNames(page)).toHaveText(['Nordlicht Software GmbH', 'Hafen Labs']);

	const button = page.getByRole('button', { name: 'I followed up' });
	await button.focus();
	await page.keyboard.press('Enter');

	await expect(page.getByRole('status')).toHaveText('Next follow-up on Jan 18, 2027.');
	await expect(button).toBeFocused();
	await expect(page.locator('aside')).toContainText(
		'Ask again on Jan 18, 2027 if there is no reply.'
	);
	await expect(page.getByLabel('Day to follow up')).toHaveValue('2027-01-18');
	await expect(listNames(page)).toHaveText(['Hafen Labs', 'Nordlicht Software GmbH']);
	const listItem = page.getByRole('link', { name: 'Nordlicht' });
	await expect(listItem).toHaveAttribute('aria-current', 'page');
	await expect(listItem).toContainText('Waiting for a reply');

	await page.reload();
	await expect(listNames(page)).toHaveText(['Hafen Labs', 'Nordlicht Software GmbH']);
	await expect(page.locator('aside')).toContainText(
		'Ask again on Jan 18, 2027 if there is no reply.'
	);
	await expect(page.getByLabel('Day to follow up')).toHaveValue('2027-01-18');
});

test('changing the day with Enter and clearing it persist across reloads, and a cleared day never asks', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	await seed({ records: [newerWaiting, applied()] });
	await page.goto(`#/records/${record.id}`);

	const input = page.getByLabel('Day to follow up');
	await expect(input).toHaveValue('2027-01-04');
	await input.fill('2027-01-25');
	await input.press('Enter');

	await expect(page.getByRole('status')).toHaveText('Next follow-up on Jan 25, 2027.');
	await expect(input).toBeFocused();
	await expect(page.locator('aside')).toContainText(
		'Ask again on Jan 25, 2027 if there is no reply.'
	);
	await expect(listNames(page)).toHaveText(['Hafen Labs', 'Nordlicht Software GmbH']);

	await page.reload();
	await expect(page.getByLabel('Day to follow up')).toHaveValue('2027-01-25');
	await expect(page.locator('aside')).toContainText(
		'Ask again on Jan 25, 2027 if there is no reply.'
	);

	await page.getByLabel('Day to follow up').fill('');
	await page.getByRole('button', { name: 'Save day' }).click();
	await expect(page.getByRole('status')).toHaveText('app-ply no longer asks you to follow up.');
	await expect(page.getByRole('button', { name: 'Save day' })).toBeFocused();
	await expect(page.locator('aside')).toContainText(
		'No day is set, so app-ply does not ask you to follow up.'
	);
	await expect(page.getByLabel('Day to follow up')).toHaveValue('');

	await page.reload();
	await expect(page.locator('aside')).toContainText(
		'No day is set, so app-ply does not ask you to follow up.'
	);
	await expect(page.getByLabel('Day to follow up')).toHaveValue('');

	await page.clock.setFixedTime('2028-01-04T10:00:00Z');
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toContainText('Waiting for a reply');
	await expect(page.locator('aside')).toContainText(
		'No day is set, so app-ply does not ask you to follow up.'
	);
});

test('refuses a half-typed date via browser validation without clearing the stored day', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	await seed({ records: [applied({ followUpOn: '2027-01-10' })] });
	await page.goto(`#/records/${record.id}`);

	const input = page.getByLabel('Day to follow up');
	await input.focus();
	await page.keyboard.press('Backspace');
	expect(await input.evaluate((el: HTMLInputElement) => el.validity.badInput)).toBe(true);

	await page.getByRole('button', { name: 'Save day' }).click();
	expect(await readFollowUpOn(page, record.id)).toBe('2027-01-10');
	await expect(page.locator('aside')).toContainText(
		'Ask again on Jan 10, 2027 if there is no reply.'
	);
});

test('recording an interview hides follow-up, and removing it brings back the same changed day', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	await seed({ records: [newerWaiting, applied({ followUpOn: '2027-01-02' })] });
	await page.goto(`#/records/${record.id}`);
	await expect(listNames(page)).toHaveText(['Nordlicht Software GmbH', 'Hafen Labs']);
	await expect(page.locator('aside')).toContainText('Follow-up day: Jan 2, 2027.');

	await page.getByLabel('What happened?').selectOption('interview');
	await page.getByLabel('Date').fill('2027-01-10');
	await page.getByRole('button', { name: 'Save outcome' }).click();

	await expect(page.getByRole('heading', { name: 'Follow up' })).toHaveCount(0);
	await expect(listNames(page)).toHaveText(['Hafen Labs', 'Nordlicht Software GmbH']);
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toContainText(
		'Interview on Jan 10, 2027'
	);

	await page.getByRole('button', { name: 'Remove Interview on Jan 10, 2027' }).click();
	await expect(page.getByRole('heading', { name: 'Follow up' })).toBeVisible();
	await expect(page.locator('aside')).toContainText('Follow-up day: Jan 2, 2027.');
	await expect(page.getByLabel('Day to follow up')).toHaveValue('2027-01-02');
	await expect(listNames(page)).toHaveText(['Nordlicht Software GmbH', 'Hafen Labs']);
});

test('undo after a changed day shows no dialog, and marking again starts with a new day', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({ records: [applied({ followUpOn: '2027-01-20' })] });
	await page.goto(`#/records/${record.id}`);

	await page.getByRole('button', { name: 'I have not applied yet' }).click();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByRole('status')).toHaveText('No longer marked as applied.');
	expect(await readFollowUpOn(page, record.id)).toBeUndefined();

	await page.getByLabel('Applied on').fill('2026-12-21');
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.locator('aside')).toContainText(
		'Ask again on Jan 4, 2027 if there is no reply.'
	);
	await expect(page.getByLabel('Day to follow up')).toHaveValue('2027-01-04');
});

test('two tabs: an outcome recorded in one stops I followed up in the other and focuses Next step', async ({
	page,
	context,
	seed
}) => {
	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	await seed({ records: [applied()] });
	await page.goto(`#/records/${record.id}`);

	const tab = await context.newPage();
	await tab.clock.setFixedTime('2027-01-04T10:00:00Z');
	await tab.goto(`${APP}#/records/${record.id}`);
	await tab.getByLabel('What happened?').selectOption('interview');
	await tab.getByLabel('Date').fill('2027-01-10');
	await tab.getByRole('button', { name: 'Save outcome' }).click();
	await expect(tab.getByRole('status')).toHaveText('Outcome saved.');
	await tab.close();

	await page.getByRole('button', { name: 'I followed up' }).click();
	await expect(page.getByRole('heading', { name: 'Next step' })).toBeFocused();
	await expect(page.getByRole('heading', { name: 'Follow up' })).toHaveCount(0);
	await expect(page.locator('aside')).toContainText('Interview on Jan 10, 2027');
	expect(await readFollowUpOn(page, record.id)).toBeUndefined();
});

test('keeps the typed day and focuses the error when storage is full', async ({ page, seed }) => {
	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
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

	const input = page.getByLabel('Day to follow up');
	await input.fill('2027-02-01');
	await page.getByRole('button', { name: 'Save day' }).click();

	await expect(page.locator('.problem')).toContainText('could not save or read');
	await expect(page.locator('.problem')).toBeFocused();
	await expect(input).toHaveValue('2027-02-01');
});

test('overnight: visibilitychange moves a newly due entry to the top and keeps focus on its link', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2027-01-03T10:00:00Z');
	// Three entries so Nordlicht moves across two stationary ones rather than another moving around it.
	await seed({ records: [newerWaiting, withInterview, applied()] });
	await page.goto(`#/records/${newerWaiting.id}`);
	await expect(listNames(page)).toHaveText(['Hafen Labs', 'Kiosk Labs', 'Nordlicht Software GmbH']);

	const link = page.getByRole('link', { name: 'Nordlicht' });
	await link.focus();
	await expect(link).toBeFocused();

	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

	await expect(listNames(page)).toHaveText(['Nordlicht Software GmbH', 'Hafen Labs', 'Kiosk Labs']);
	await expect(link).toContainText('Time to follow up');
	await expect(page.getByRole('link', { name: 'Hafen Labs' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(link).toBeFocused();
});

test('overnight: a tab that stayed visible updates the list when its window gets the focus back', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2027-01-03T10:00:00Z');
	await seed({ records: [newerWaiting, applied()] });
	await page.goto(`#/records/${newerWaiting.id}`);
	await expect(listNames(page)).toHaveText(['Hafen Labs', 'Nordlicht Software GmbH']);

	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));

	await expect(listNames(page)).toHaveText(['Nordlicht Software GmbH', 'Hafen Labs']);
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toContainText('Time to follow up');
});

test('a backup restored in an empty browser brings back a changed and a cleared day', async ({
	page,
	seed,
	otherPage: empty
}) => {
	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	const changed = applied({ followUpOn: '2027-01-25' });
	const cleared = { ...newerWaiting, followUpOn: null };
	await seed({ records: [changed, cleared] });

	await page.goto('#/settings');
	const waiting = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download backup' }).click();
	const content = await readFile(await (await waiting).path(), 'utf8');

	await empty.clock.setFixedTime('2027-01-04T10:00:00Z');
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

	await empty.goto(`#/records/${changed.id}`);
	await expect(empty.locator('aside')).toContainText(
		'Ask again on Jan 25, 2027 if there is no reply.'
	);
	await expect(empty.getByLabel('Day to follow up')).toHaveValue('2027-01-25');

	await empty.goto(`#/records/${cleared.id}`);
	await expect(empty.locator('aside')).toContainText(
		'No day is set, so app-ply does not ask you to follow up.'
	);
	await expect(empty.getByLabel('Day to follow up')).toHaveValue('');
});

test('fits a 360 px screen without sideways scrolling', async ({ page, seed }) => {
	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	await page.setViewportSize({ width: 360, height: 740 });
	await seed({ records: [newerWaiting, applied()] });
	await page.goto(`#/records/${record.id}`);
	await expect(page.locator('aside')).toContainText('Follow-up day: Jan 4, 2027.');
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('visual and axe: follow-up', async ({ page, seed, inspect }) => {
	await page.clock.setFixedTime('2027-01-04T10:00:00Z');
	await seed({ records: [newerWaiting, applied(), withInterview] });
	await page.goto(`#/records/${record.id}`);
	await expect(listNames(page)).toHaveText(['Nordlicht Software GmbH', 'Hafen Labs', 'Kiosk Labs']);
	await expect(page.locator('aside')).toContainText('Follow-up day: Jan 4, 2027.');
	await inspect('records-follow-up');
});
