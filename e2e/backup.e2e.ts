import { readFile } from 'node:fs/promises';
import { makePdf } from '../tests/pdf';
import { downloadFrom, expect, pagesOf, record, test, withDocuments } from './fixtures';

const asFile = (content: string) => ({
	name: 'backup.json',
	mimeType: 'application/json',
	buffer: Buffer.from(content)
});

test('moves everything to an empty browser', async ({ page, seed, inspect, otherPage: other }) => {
	const pdf = makePdf(['Work']);
	const sentLetter = makePdf(['Sent cover letter']);
	const certificates = [
		{ id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0fc001', name: 'Arbeitszeugnis', pdf }
	];
	const records = [
		{ ...withDocuments({ language: 'en' }), status: 'applied' as const, appliedAt: '2026-12-21' }
	];
	const sent = [
		{
			id: record.id,
			files: [
				{
					type: 'letter' as const,
					name: 'Alex-Mueller_Cover-letter_Nordlicht.pdf',
					bytes: sentLetter
				}
			]
		}
	];
	await seed({ cvDetails: true, photo: true, records, certificates, sent });
	await page.goto('#/settings');
	const waiting = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download backup' }).click();
	const file = await waiting;
	expect(file.suggestedFilename()).toMatch(/^app-ply-backup-\d{4}-\d{2}-\d{2}\.json$/);
	const content = (await readFile(await file.path(), 'utf8')).replace(
		/"exportedAt":"[^"]+"/,
		'"exportedAt":"2026-12-21T10:00:00.000Z"'
	);

	// This browser changes afterwards; the dialog has to say what would be replaced.
	const input = page.getByLabel('Restore from a backup file');
	await input.setInputFiles(asFile(content));
	await expect(page.getByRole('button', { name: 'Keep my data' })).toBeFocused();
	await inspect('backup-confirm');
	await page.keyboard.press('Escape');
	await expect(input).toBeFocused();

	await other.goto('#/settings');
	await expect(other).toHaveURL('#/setup');
	await other.evaluate(async () => {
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
	await other.goto('#/settings');
	await other.getByLabel('Restore from a backup file').setInputFiles(asFile(content));
	await expect(other.getByText('Applications in this browser: 0.')).toBeVisible();
	await other.getByRole('button', { name: 'Replace with backup' }).click();
	await expect(other).toHaveURL(/#\/records\/[0-9a-f-]{36}$/);
	await expect(other.getByRole('status')).toHaveText('Backup restored.');
	await expect(other.getByRole('heading', { level: 1 })).toBeFocused();
	await expect(other.getByRole('link', { name: 'Nordlicht' })).toBeVisible();
	const restored = await downloadFrom(other, 'Download Cover letter');
	expect(restored.bytes.equals(sentLetter)).toBe(true);
	await other.goto('#/settings');
	await expect(other.getByLabel('Model')).toHaveValue('sonnet');
	await other.goto('#/profile/person');
	await expect(other.getByLabel('Name', { exact: true })).toHaveValue('Alex Müller');
	await expect(other.getByRole('img', { name: 'Your photo' })).toBeVisible();
	await other.goto(`#/records/${record.id}/letter`);
	const both = 'Download letter and CV as one PDF';
	await expect(other.getByRole('button', { name: both })).toBeEnabled();
	const pages = await pagesOf((await downloadFrom(other, both)).bytes);
	expect(pages.slice(2)).toEqual(await pagesOf(pdf));
});

test('a backup from the app before the extension is restored completely', async ({
	page,
	seed
}) => {
	const old = await readFile(`${import.meta.dirname}/../tests/backup-slice-2.json`, 'utf8');
	await seed({ profile: false });
	await page.goto('#/settings');
	await page.getByLabel('Restore from a backup file').setInputFiles(asFile(old));
	await expect(page.getByText('Applications in the backup from Dec 21, 2026: 2.')).toBeVisible();
	await page.getByRole('button', { name: 'Replace with backup' }).click();
	await expect(page.getByRole('status')).toHaveText('Backup restored.');
	await expect(page.getByRole('link', { name: 'Applied Dec 21, 2026' })).toBeVisible();

	// Saving again has to give the same file, apart from its own date and the renamed app field.
	await page.goto('#/settings');
	const waiting = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download backup' }).click();
	const again = JSON.parse(await readFile(await (await waiting).path(), 'utf8')) as object;
	const { exportedAt } = JSON.parse(old) as { exportedAt: string };
	expect({ ...again, exportedAt }).toEqual({
		...(JSON.parse(old) as Record<string, unknown>),
		app: 'app-ply'
	});
});

test('a backup made with Gemini brings Gemini back', async ({ page, seed, otherPage: other }) => {
	await seed({ settings: 'gemini' });
	await page.goto('#/settings');
	const waiting = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download backup' }).click();
	const content = await readFile(await (await waiting).path(), 'utf8');

	await other.goto('#/setup');
	await other.getByRole('radio', { name: 'Claude Code' }).check();
	await other.getByRole('button', { name: 'Check connection' }).click();
	await other.getByRole('button', { name: 'Next' }).click();
	await other.getByRole('button', { name: 'Finish setup' }).click();
	await expect(other).toHaveURL('#/profile/text');
	await other.goto('#/settings');
	await expect(other.getByRole('radio', { name: 'Claude Code' })).toBeChecked();
	await other.getByLabel('Restore from a backup file').setInputFiles(asFile(content));
	await other.getByRole('button', { name: 'Replace with backup' }).click();
	await expect(other.getByRole('status')).toHaveText('Backup restored.');
	await other.goto('#/settings');
	await expect(other.getByRole('radio', { name: 'Gemini (Antigravity)' })).toBeChecked();
	await expect(other.getByLabel('Model')).toHaveValue('gemini-4-neon');
});

test('a damaged file changes nothing', async ({ page, seed }) => {
	await seed({ records: [record] });
	await page.goto('#/settings');
	const input = page.getByLabel('Restore from a backup file');
	await input.setInputFiles(asFile('{"app":"app-ply","version":1,"records":[{}]}'));
	await expect(page.getByText('This file is not a complete app-ply backup')).toBeVisible();
	await page.goto('#/records');
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toBeVisible();
});
