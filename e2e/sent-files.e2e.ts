import type { Page } from '@playwright/test';
import { fullLetter } from '../tests/long';
import { makePdf } from '../tests/pdf';
import { APP, downloadFrom, expect, pagesOf, record, test, withDocuments } from './fixtures';

const applied = (base = withDocuments({ language: 'en' })) => ({
	...base,
	status: 'applied' as const,
	appliedAt: '2026-12-21'
});
const other = {
	...record,
	id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
	createdAt: '2026-12-05T10:00:00.000Z',
	status: 'applied' as const,
	appliedAt: '2026-12-21',
	analysis: { ...record.analysis, company: { name: 'Hafen Labs', summary: 'A small studio.' } }
};

const readSentKey = (page: Page, id: string) =>
	page.evaluate(async (recordId) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('apply', 1);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(new Error('open failed'));
		});
		const value = await new Promise<unknown>((resolve) => {
			const req = db
				.transaction('profile', 'readonly')
				.objectStore('profile')
				.get(`sent-${recordId}`);
			req.onsuccess = () => resolve(req.result);
		});
		db.close();
		return value;
	}, id);

const textOf = async (bytes: Buffer) =>
	(await pagesOf(bytes))
		.flat()
		.map(({ str }) => str)
		.join(' ');

test('marking as applied keeps immutable PDFs that open in a new tab and download unchanged', async ({
	page,
	context,
	seed
}) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({ cvDetails: true, photo: true, records: [withDocuments({ language: 'en' })] });
	await page.goto(`#/records/${record.id}`);
	await expect(
		page.getByText('app-ply then keeps a copy of your letter and CV as they are at that moment.')
	).toBeVisible();

	await page.getByLabel('Applied on').fill('2026-12-21');
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByRole('heading', { name: 'Next step' })).toBeFocused();
	await expect(page.getByRole('heading', { name: 'What you sent' })).toBeVisible();
	// Two real Chrome prints run one after the other.
	await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible({
		timeout: 20_000
	});
	await expect(page.getByRole('button', { name: 'Download CV' })).toBeVisible();
	await expect(page.getByRole('status')).toHaveText('Copy saved.');

	await page.reload();
	await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Download CV' })).toBeVisible();

	const opened = context.waitForEvent('page');
	await page.getByRole('link', { name: 'Open Cover letter (opens in a new tab)' }).click();
	const tab = await opened;
	await tab.waitForLoadState();
	expect(await tab.evaluate(() => document.contentType)).toBe('application/pdf');
	await tab.close();

	const before = await downloadFrom(page, 'Download Cover letter');
	expect(before.name).toBe('Alex-Mueller_Cover-letter_Nordlicht-Software-GmbH.pdf');
	expect(await textOf(before.bytes)).toContain('Dear Nordlicht team,');

	// Change the letter, the template, and the photo; the kept copy must stay byte-for-byte identical.
	await page.goto(`#/records/${record.id}/letter`);
	await page.getByLabel('Greeting').fill('Completely changed greeting,');
	await page.getByRole('radio', { name: 'Plain, one column' }).check();
	await page.goto('#/profile/person');
	await page.getByRole('button', { name: 'Remove photo' }).click();
	await expect(page.getByRole('status')).toHaveText('Photo removed.');

	await page.goto(`#/records/${record.id}`);
	const after = await downloadFrom(page, 'Download Cover letter');
	expect(after.bytes.equals(before.bytes)).toBe(true);
	expect(await textOf(after.bytes)).toContain('Dear Nordlicht team,');
	expect(await textOf(after.bytes)).not.toContain('Completely changed greeting,');
});

test('a kept file carrying HTML bytes still opens as application/pdf, never as a web page', async ({
	page,
	context,
	seed
}) => {
	const html = Buffer.from('<!doctype html><html><body><h1>Hijacked</h1></body></html>');
	await seed({
		records: [applied()],
		sent: [
			{
				id: record.id,
				files: [{ type: 'letter', name: 'Alex_Cover-letter_Nordlicht.pdf', bytes: html }]
			}
		]
	});
	await page.goto(`#/records/${record.id}`);
	const opened = context.waitForEvent('page');
	await page.getByRole('link', { name: 'Open Cover letter (opens in a new tab)' }).click();
	const tab = await opened;
	await tab.waitForLoadState();
	expect(await tab.evaluate(() => document.contentType)).toBe('application/pdf');
	await expect(tab.getByRole('heading', { name: 'Hijacked' })).toHaveCount(0);
	await tab.close();
});

test.describe('without helper', () => {
	test.use({ helper: false });

	test('marks as applied, shows the notice, and saves copies once the helper is installed', async ({
		page,
		seed,
		browserWithTool
	}) => {
		await seed({ cvDetails: true, records: [withDocuments({ language: 'en' })] });
		await page.goto(`#/records/${record.id}`);
		await page.getByLabel('Applied on').fill('2026-12-21');
		await page.getByRole('button', { name: 'Mark as applied' }).click();
		await expect(page.getByText('You applied on Dec 21, 2026.')).toBeVisible();
		await expect(page.locator('.problem')).toContainText(
			'The helper on this computer does not answer'
		);
		await expect(page.locator('.problem')).toBeFocused();
		await expect(page.getByText('There is no copy of what you sent.')).toBeVisible();

		browserWithTool.installHelper();
		await page.getByRole('button', { name: 'Save a copy now' }).click();
		await expect(page.getByRole('heading', { name: 'What you sent' })).toBeFocused();
		await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible({
			timeout: 20_000
		});
		await expect(page.getByRole('button', { name: 'Download CV' })).toBeVisible();
		await expect(page.getByRole('status')).toHaveText('Copy saved.');
	});
});

test('marks as applied and keeps texts when printing fails, text is too long, or storage is full', async ({
	page,
	seed,
	answer
}) => {
	// 1. Printing fails once.
	await seed({ cvDetails: true, records: [withDocuments({ language: 'en' })] });
	await page.goto(`#/records/${record.id}`);
	await answer('pdf', { ok: false, code: 'render-failed' });
	await page.getByLabel('Applied on').fill('2026-12-21');
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByText('You applied on Dec 21, 2026.')).toBeVisible();
	await expect(page.locator('.problem')).toContainText('The PDF could not be made.');
	await expect(page.locator('.problem')).toBeFocused();
	await expect(page.getByText('There is no copy of what you sent.')).toBeVisible();
	await page.reload();
	await expect(page.getByText('You applied on Dec 21, 2026.')).toBeVisible();
	await page.goto(`#/records/${record.id}/letter`);
	await expect(page.getByLabel('Greeting')).toHaveValue('Dear Nordlicht team,');

	// 2. Letter is too long for its page.
	const tooLong = withDocuments({
		language: 'en',
		letter: {
			en: { current: { ...fullLetter, body: fullLetter.body.repeat(4) }, request: '' }
		}
	});
	await seed({ cvDetails: true, records: [tooLong] });
	await page.goto(`#/records/${record.id}`);
	await page.getByLabel('Applied on').fill('2026-12-21');
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByText('You applied on Dec 21, 2026.')).toBeVisible();
	await expect(page.locator('.problem')).toContainText(
		'A text is too long for its page, so no copy was saved.'
	);
	await expect(page.locator('.problem')).toBeFocused();
	await expect(page.getByText('There is no copy of what you sent.')).toBeVisible();

	// 3. Writing the kept file hits QuotaExceededError.
	await seed({ cvDetails: true, records: [withDocuments({ language: 'en' })] });
	await page.goto(`#/records/${record.id}`);
	await page.evaluate(() => {
		const put = Reflect.get(IDBObjectStore.prototype, 'put') as (
			this: IDBObjectStore,
			value: unknown,
			key?: IDBValidKey
		) => IDBRequest<IDBValidKey>;
		IDBObjectStore.prototype.put = function (value: unknown, key) {
			if (typeof key === 'string' && key.startsWith('sent-')) {
				throw new DOMException('full', 'QuotaExceededError');
			}
			return put.call(this, value, key);
		};
	});
	await page.getByLabel('Applied on').fill('2026-12-21');
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByText('You applied on Dec 21, 2026.')).toBeVisible();
	await expect(page.locator('.problem')).toContainText('could not save or read', {
		timeout: 20_000
	});
	await expect(page.locator('.problem')).toBeFocused();
	await expect(page.getByText('There is no copy of what you sent.')).toBeVisible();
	await page.reload();
	await expect(page.getByText('You applied on Dec 21, 2026.')).toBeVisible();
	await page.goto(`#/records/${record.id}/letter`);
	await expect(page.getByLabel('Greeting')).toHaveValue('Dear Nordlicht team,');
});

test('keeps only the letter when there is no CV, and shows nothing when there are no documents', async ({
	page,
	seed
}) => {
	// sampleDocuments has a German letter and only an English CV, so in German only the letter exists.
	const letterOnly = withDocuments({ language: 'de' });
	const noDocs = { ...other, status: 'considering' as const, appliedAt: undefined };
	await seed({ cvDetails: true, records: [letterOnly, noDocs] });

	await page.goto(`#/records/${letterOnly.id}`);
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible({
		timeout: 20_000
	});
	await expect(page.getByRole('button', { name: 'Download CV' })).toHaveCount(0);

	await page.goto(`#/records/${noDocs.id}`);
	await expect(page.getByText('keeps a copy of your letter and CV')).toHaveCount(0);
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByRole('status')).toHaveText('Marked as applied.');
	await expect(page.getByRole('heading', { name: 'What you sent' })).toHaveCount(0);
	await expect(page.getByText('There is no copy of what you sent.')).toHaveCount(0);
});

test('keeps working after switching applications without leaking progress or errors', async ({
	page,
	seed,
	answer
}) => {
	const heldPdf = makePdf(['Held letter']).toString('base64');
	await seed({ cvDetails: true, records: [withDocuments({ language: 'en' }), other] });
	await page.goto(`#/records/${record.id}`);
	const release = await answer('pdf', { ok: true, data: heldPdf }, { hold: true });

	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByText('Saving a copy of your letter and CV…')).toBeVisible();

	await page.getByRole('link', { name: 'Hafen Labs' }).click();
	await expect(page).toHaveURL(`#/records/${other.id}`);
	await expect(page.getByText('Saving a copy of your letter and CV…')).toHaveCount(0);
	await expect(page.locator('.problem')).toHaveCount(0);

	await release();
	await expect.poll(() => readSentKey(page, record.id)).toBeDefined();
	await expect(page.locator('.problem')).toHaveCount(0);

	await page.getByRole('link', { name: 'Nordlicht' }).click();
	await expect(page).toHaveURL(`#/records/${record.id}`);
	await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Download CV' })).toBeVisible();
});

test('an error arriving after leaving the page is not shown; the missing notice is', async ({
	page,
	seed,
	answer
}) => {
	await seed({ cvDetails: true, records: [withDocuments({ language: 'en' }), other] });
	await page.goto(`#/records/${record.id}`);
	const release = await answer('pdf', { ok: false, code: 'render-failed' }, { hold: true });

	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByText('Saving a copy of your letter and CV…')).toBeVisible();

	await page.getByRole('link', { name: 'Hafen Labs' }).click();
	await expect(page).toHaveURL(`#/records/${other.id}`);
	await release();
	await expect(page.locator('.problem')).toHaveCount(0);

	await page.getByRole('link', { name: 'Nordlicht' }).click();
	await expect(page.getByText('There is no copy of what you sent.')).toBeVisible();
	await expect(page.locator('.problem')).toHaveCount(0);
});

test('undoing in a second tab while files are made stores nothing', async ({
	page,
	context,
	seed,
	answer
}) => {
	const heldPdf = makePdf(['Held letter']).toString('base64');
	await seed({ cvDetails: true, records: [withDocuments({ language: 'en' })] });
	await page.goto(`#/records/${record.id}`);
	const release = await answer('pdf', { ok: true, data: heldPdf }, { hold: true });

	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByText('Saving a copy of your letter and CV…')).toBeVisible();

	const tab = await context.newPage();
	await tab.goto(`${APP}#/records/${record.id}`);
	await tab.getByRole('button', { name: 'I have not applied yet' }).click();
	await expect(tab.getByRole('status')).toHaveText('No longer marked as applied.');
	await tab.close();

	await release();
	await expect(page.getByText('Saving a copy of your letter and CV…')).toHaveCount(0);
	expect(await readSentKey(page, record.id)).toBeUndefined();
	await expect(page.locator('.problem')).toHaveCount(0);
});

test('undoing and marking again while files are made keeps only the new ones', async ({
	page,
	seed,
	answer
}) => {
	const heldPdf = makePdf(['Held letter']).toString('base64');
	await seed({ cvDetails: true, records: [withDocuments({ language: 'en' })] });
	await page.goto(`#/records/${record.id}`);
	const release = await answer('pdf', { ok: true, data: heldPdf }, { hold: true });

	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByText('Saving a copy of your letter and CV…')).toBeVisible();
	await page.getByRole('button', { name: 'I have not applied yet' }).click();

	// In German only the letter is written, so the new files differ from those still being made.
	await page.getByRole('link', { name: 'Letter', exact: true }).click();
	await page.getByRole('radio', { name: 'German' }).check();
	await page.getByRole('link', { name: 'Analysis', exact: true }).click();
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await release();

	await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible({
		timeout: 20_000
	});
	await expect(page.getByRole('button', { name: 'Download CV' })).toHaveCount(0);
	const kept = await downloadFrom(page, 'Download Cover letter');
	expect(kept.name).toContain('Anschreiben');
});

test('a copy error stays when another application finishes its copy', async ({
	page,
	seed,
	answer
}) => {
	const heldPdf = makePdf(['Held letter']).toString('base64');
	const tooLong = withDocuments({
		language: 'en',
		letter: {
			en: { current: { ...fullLetter, body: fullLetter.body.repeat(4) }, request: '' }
		}
	}).documents;
	await seed({
		cvDetails: true,
		records: [withDocuments({ language: 'en' }), { ...other, documents: tooLong }]
	});
	await page.goto(`#/records/${record.id}`);
	const release = await answer('pdf', { ok: true, data: heldPdf }, { hold: true });
	await page.getByRole('button', { name: 'Mark as applied' }).click();

	await page.getByRole('link', { name: 'Hafen Labs' }).click();
	await page.getByRole('button', { name: 'Save a copy now' }).click();
	await expect(page.locator('.problem')).toContainText('A text is too long for its page');

	// A change that only a reload shows, to know that the reload has happened.
	await page.evaluate(async (id) => {
		const db = await new Promise<IDBDatabase>((resolve) => {
			const request = indexedDB.open('apply', 1);
			request.onsuccess = () => resolve(request.result);
		});
		const write = db.transaction('records', 'readwrite');
		const store = write.objectStore('records');
		const request = store.get(id);
		request.onsuccess = () => {
			const stored = request.result as { analysis: { company: { name: string } } };
			stored.analysis.company.name = 'Hafen Renamed';
			store.put(stored);
		};
		await new Promise((resolve) => (write.oncomplete = resolve));
		db.close();
	}, other.id);
	await release();

	await expect(page.getByRole('heading', { level: 1, name: 'Hafen Renamed' })).toBeVisible({
		timeout: 20_000
	});
	await expect(page.locator('.problem')).toContainText('A text is too long for its page');
});

test('files saved in another tab are not deleted without asking', async ({ page, seed }) => {
	await seed({ cvDetails: true, records: [applied()] });
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByText('There is no copy of what you sent.')).toBeVisible();

	// As another tab would, after this page has loaded.
	await page.evaluate(async (id) => {
		const db = await new Promise<IDBDatabase>((resolve) => {
			const request = indexedDB.open('apply', 1);
			request.onsuccess = () => resolve(request.result);
		});
		const write = db.transaction('profile', 'readwrite');
		write.objectStore('profile').put(
			{
				savedAt: '2026-12-21T10:00:00.000Z',
				files: [{ type: 'letter', name: 'Alex_Cover-letter.pdf', bytes: new Uint8Array([37]) }]
			},
			`sent-${id}`
		);
		await new Promise((resolve) => (write.oncomplete = resolve));
		db.close();
	}, record.id);

	await page.getByRole('button', { name: 'I have not applied yet' }).click();
	await expect(page.getByRole('button', { name: 'Keep everything' })).toBeFocused();
	await page.getByRole('button', { name: 'Keep everything' }).click();
	await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible();
	expect(await readSentKey(page, record.id)).toBeDefined();
});

test('undoing with kept files asks first via keyboard and deletes them on confirm', async ({
	page,
	seed
}) => {
	await seed({
		records: [applied()],
		sent: [
			{
				id: record.id,
				files: [
					{ type: 'letter', name: 'Alex_Cover-letter_Nordlicht.pdf', bytes: makePdf(['Letter']) },
					{ type: 'cv', name: 'Alex_CV_Nordlicht.pdf', bytes: makePdf(['CV']) }
				]
			}
		]
	});
	await page.goto(`#/records/${record.id}`);

	const trigger = page.getByRole('button', { name: 'I have not applied yet' });
	await trigger.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: 'Keep everything' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();
	await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible();

	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: 'Keep everything' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Delete and mark as not applied' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { name: 'Next step' })).toBeFocused();
	await expect(page.getByRole('status')).toHaveText('No longer marked as applied.');
	await expect(page.getByRole('heading', { name: 'What you sent' })).toHaveCount(0);
	expect(await readSentKey(page, record.id)).toBeUndefined();
});

test('deleting an application also deletes its kept files from profile storage', async ({
	page,
	seed
}) => {
	await seed({
		records: [applied()],
		sent: [
			{
				id: record.id,
				files: [
					{ type: 'letter', name: 'Alex_Cover-letter_Nordlicht.pdf', bytes: makePdf(['Letter']) }
				]
			}
		]
	});
	await page.goto(`#/records/${record.id}`);
	await page.getByRole('button', { name: 'Delete application' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete application' }).click();
	await expect(page.getByRole('status')).toHaveText('Application deleted.');
	expect(await readSentKey(page, record.id)).toBeUndefined();
});

test('fits a 360 px screen without sideways scrolling when files are kept or missing', async ({
	page,
	seed
}) => {
	await page.setViewportSize({ width: 360, height: 740 });
	const missing = { ...other, documents: withDocuments({ language: 'en' }).documents };
	await seed({
		records: [applied(), missing],
		sent: [
			{
				id: record.id,
				files: [
					{ type: 'letter', name: 'Alex_Cover-letter_Nordlicht.pdf', bytes: makePdf(['Letter']) },
					{ type: 'cv', name: 'Alex_CV_Nordlicht.pdf', bytes: makePdf(['CV']) }
				]
			}
		]
	});
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible();
	let overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);

	await page.goto(`#/records/${missing.id}`);
	await expect(page.getByRole('button', { name: 'Save a copy now' })).toBeVisible();
	overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('visual and axe: kept files', async ({ page, seed, inspect }) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({
		records: [applied()],
		sent: [
			{
				id: record.id,
				savedAt: '2026-12-21T10:00:00.000Z',
				files: [
					{ type: 'letter', name: 'Alex_Cover-letter_Nordlicht.pdf', bytes: makePdf(['Letter']) },
					{ type: 'cv', name: 'Alex_CV_Nordlicht.pdf', bytes: makePdf(['CV']) }
				]
			}
		]
	});
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible();
	await inspect('records-sent');
});

test('visual and axe: application marked before this update shows missing notice', async ({
	page,
	seed,
	inspect
}) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({ records: [applied()] });
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByText('There is no copy of what you sent.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Save a copy now' })).toBeVisible();
	await inspect('records-sent-missing');
});

test('visual and axe: undo confirmation dialog', async ({ page, seed, inspect }) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({
		records: [applied()],
		sent: [
			{
				id: record.id,
				savedAt: '2026-12-21T10:00:00.000Z',
				files: [
					{ type: 'letter', name: 'Alex_Cover-letter_Nordlicht.pdf', bytes: makePdf(['Letter']) },
					{ type: 'cv', name: 'Alex_CV_Nordlicht.pdf', bytes: makePdf(['CV']) }
				]
			}
		]
	});
	await page.goto(`#/records/${record.id}`);
	await page.getByRole('button', { name: 'I have not applied yet' }).click();
	await expect(page.getByRole('button', { name: 'Keep everything' })).toBeFocused();
	await inspect('records-sent-undo');
});
