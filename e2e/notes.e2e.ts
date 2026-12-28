import { readFile } from 'node:fs/promises';
import type { ApplicationRecord } from '../src/lib/schemas';
import { APP, expect, fillStorage, readRecord, record, test, withDocuments } from './fixtures';

const LABEL = 'Names, calls, and interview details';
const NOT_SAVED = 'Your note is not saved. Copy it before you leave this page.';

const other: ApplicationRecord = {
	...record,
	id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
	createdAt: '2026-12-05T10:00:00.000Z',
	notes: 'Hafen Labs note',
	analysis: { ...record.analysis, company: { name: 'Hafen Labs', summary: 'A small studio.' } }
};

test('reaches the field by keyboard, saves two lines with markup as text, and survives reload', async ({
	page,
	seed
}) => {
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);

	const field = page.getByLabel(LABEL);
	await expect(field).toHaveAccessibleDescription('Saved as you type. Never sent to the AI.');
	await expect(page.getByRole('alert')).toHaveText('');

	await page.getByRole('button', { name: 'Mark as applied' }).focus();
	await page.keyboard.press('Tab');
	await expect(field).toBeFocused();

	await page.keyboard.type('<b>x</b>');
	await page.keyboard.press('Enter');
	await page.keyboard.type('Second line');
	await expect
		.poll(async () => (await readRecord(page, record.id))?.notes)
		.toBe('<b>x</b>\nSecond line');

	await page.reload();
	await expect(field).toHaveValue('<b>x</b>\nSecond line');
	await expect(page.locator('aside b')).toHaveCount(0);
	await expect(page.locator('b')).toHaveCount(0);
});

test('shows an alert and keeps text and focus when storage is full, then clears it on the next save', async ({
	page,
	seed
}) => {
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);

	const field = page.getByLabel(LABEL);
	const alert = page.getByRole('alert');
	await expect(alert).toHaveCount(1);
	await expect(alert).toHaveText('');

	const freeStorage = await fillStorage(page);

	await field.focus();
	await page.keyboard.type('Draft note');
	await expect(alert).toHaveText(NOT_SAVED);
	await expect(field).toHaveValue('Draft note');
	await expect(field).toBeFocused();

	await freeStorage();

	await page.keyboard.type(' saved');
	await expect(alert).toHaveText('');
	await expect(field).toBeFocused();
	await expect
		.poll(async () => (await readRecord(page, record.id))?.notes)
		.toBe('Draft note saved');

	await page.reload();
	await expect(field).toHaveValue('Draft note saved');
});

test('shows an alert and keeps the text when the application was deleted in another tab', async ({
	page,
	context,
	seed
}) => {
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);

	const tab = await context.newPage();
	await tab.goto(`${APP}#/records/${record.id}`);
	await tab.getByRole('button', { name: 'Delete application' }).click();
	await tab.getByRole('dialog').getByRole('button', { name: 'Delete application' }).click();
	await expect(tab.getByRole('status')).toHaveText('Application deleted.');
	await tab.close();

	const field = page.getByLabel(LABEL);
	await field.focus();
	await page.keyboard.type('Keep this text');
	await expect(page.getByRole('alert')).toHaveText(NOT_SAVED);
	await expect(field).toHaveValue('Keep this text');
	await expect(field).toBeFocused();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nordlicht Software GmbH');
});

test('two tabs: editing a letter does not lose a note written in the other tab', async ({
	page,
	context,
	seed
}) => {
	await seed({ cvDetails: true, records: [withDocuments()] });
	await page.goto(`#/records/${record.id}`);

	const letterTab = await context.newPage();
	await letterTab.goto(`${APP}#/records/${record.id}/letter`);
	const greeting = letterTab.getByLabel('Greeting');
	await greeting.fill('Hallo liebes Team,');
	await expect
		.poll(async () => (await readRecord(page, record.id))?.documents?.letter.de?.current.greeting)
		.toBe('Hallo liebes Team,');

	const field = page.getByLabel(LABEL);
	await field.focus();
	await page.keyboard.type('Spoke with Anna on Tuesday.');
	await expect
		.poll(async () => (await readRecord(page, record.id))?.notes)
		.toBe('Spoke with Anna on Tuesday.');

	await greeting.fill('Guten Tag zusammen,');
	await expect
		.poll(async () => (await readRecord(page, record.id))?.documents?.letter.de?.current.greeting)
		.toBe('Guten Tag zusammen,');

	await letterTab.reload();
	await expect(letterTab.getByLabel('Greeting')).toHaveValue('Guten Tag zusammen,');
	await letterTab.close();

	await page.reload();
	await expect(field).toHaveValue('Spoke with Anna on Tuesday.');
});

test('a backup restored in an empty browser shows the note', async ({
	page,
	seed,
	otherPage: empty
}) => {
	const note = 'Interview with Anna\n<b>Bring portfolio</b>';
	await seed({ records: [{ ...record, notes: note }] });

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
	await expect(empty.getByLabel(LABEL)).toHaveValue(note);
});

test('no AI run or PDF print receives the note', async ({ page, seed }) => {
	const marker = 'PRIVATE_NOTE_MARKER_94821';
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({ cvDetails: true, records: [{ ...record, notes: marker }] });
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByLabel(LABEL)).toHaveValue(marker);

	await page.evaluate(() => {
		const sent: { task: string; raw: string }[] = [];
		(globalThis as Record<string, unknown>).__sentMessages = sent;
		const connect = chrome.runtime.connectNative.bind(chrome.runtime);
		chrome.runtime.connectNative = (name) => {
			const port = connect(name);
			const post = port.postMessage.bind(port);
			return {
				onMessage: port.onMessage,
				onDisconnect: port.onDisconnect,
				disconnect: () => port.disconnect(),
				postMessage: (message: { task?: string }) => {
					sent.push({ task: String(message?.task ?? ''), raw: JSON.stringify(message) });
					post(message);
				}
			} as unknown as chrome.runtime.Port;
		};
	});

	const views = page.getByRole('navigation', { name: 'Views of this application' });
	await views.getByRole('link', { name: 'Letter' }).click();
	await page.getByRole('button', { name: 'Write letter' }).click();
	await expect(page.getByLabel('Greeting')).toBeVisible();

	await views.getByRole('link', { name: 'CV' }).click();
	await page.getByRole('button', { name: 'Adapt CV' }).click();
	await expect(page.getByLabel('About me')).toBeVisible();

	await views.getByRole('link', { name: 'Analysis' }).click();
	await page.getByLabel('Applied on').fill('2026-12-21');
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible({
		timeout: 20_000
	});
	await expect(page.getByRole('button', { name: 'Download CV' })).toBeVisible();

	const messages = await page.evaluate(
		() => (globalThis as Record<string, unknown>).__sentMessages as { task: string; raw: string }[]
	);
	const tasks = messages.map(({ task }) => task);
	expect(tasks).toContain('letter');
	expect(tasks).toContain('cv');
	expect(tasks).toContain('pdf');
	for (const { task, raw } of messages) expect(raw, task).not.toContain(marker);
});

test('a typed note stays through Mark as applied, and switching applications shows each note', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({ records: [record, other] });
	await page.goto(`#/records/${record.id}`);

	const field = page.getByLabel(LABEL);
	await field.focus();
	await page.keyboard.type('Nordlicht call note');
	await expect
		.poll(async () => (await readRecord(page, record.id))?.notes)
		.toBe('Nordlicht call note');

	await page.getByLabel('Applied on').fill('2026-12-21');
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByRole('status')).toHaveText('Marked as applied.');
	await expect(field).toHaveValue('Nordlicht call note');

	await page.reload();
	await expect(field).toHaveValue('Nordlicht call note');

	await page.getByRole('link', { name: 'Hafen Labs' }).click();
	await expect(page.getByLabel(LABEL)).toHaveValue('Hafen Labs note');

	await page.getByRole('link', { name: 'Nordlicht' }).click();
	await expect(page.getByLabel(LABEL)).toHaveValue('Nordlicht call note');
});

test('fits a 360 px screen with a long unbroken word without sideways scrolling', async ({
	page,
	seed
}) => {
	await page.setViewportSize({ width: 360, height: 740 });
	const long = 'x'.repeat(300);
	await seed({ records: [{ ...record, notes: long }] });
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByLabel(LABEL)).toHaveValue(long);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('visual and axe: notes', async ({ page, seed, inspect }) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({
		records: [
			{
				...record,
				notes: 'Spoke with Anna Weber on Dec 22.\nTechnical interview: Jan 8, 10:00.'
			}
		]
	});
	await page.goto(`#/records/${record.id}`);
	const field = page.getByLabel(LABEL);
	await expect(field).toHaveValue(
		'Spoke with Anna Weber on Dec 22.\nTechnical interview: Jan 8, 10:00.'
	);
	await inspect('records-notes');

	await fillStorage(page);
	await field.focus();
	await page.keyboard.type('\nAsk about team size.');
	await expect(page.getByRole('alert')).toHaveText(NOT_SAVED);
	await inspect('records-notes-failed');
});
