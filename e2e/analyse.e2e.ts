import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analysis } from '../tests/samples';
import type { Page } from '@playwright/test';
import { expect, record, test } from './fixtures';

const text = 'Posting text';

test('analyses a pasted posting and saves the record', async ({ page, seed, inspect }) => {
	await page.clock.setFixedTime('2026-12-21T09:00:00Z');
	await seed();
	await page.goto('/');
	await inspect('analyse-empty');
	await page.getByLabel(text).fill('Senior Frontend Engineer (m/w/d) in Berlin.');
	await page.getByRole('button', { name: 'Analyse', exact: true }).click();
	await expect(page.getByRole('heading', { name: analysis.company.name })).toBeVisible();
	await expect(page.getByRole('status')).toHaveText('Analysis saved to Records.');
	await expect(
		page.getByText(`From your profile: ${analysis.fit.strengths[0].evidence}`)
	).toBeVisible();
	await inspect('analyse-result');

	await page.getByRole('link', { name: 'Records' }).click();
	const entry = page.getByRole('link', { name: analysis.company.name });
	await expect(entry).toContainText('Dec 21, 2026 · Considering');
	await page.getByRole('link', { name: 'Analyse' }).click();
	await expect(page.getByLabel(text)).toBeEmpty();
});

test('fetches a posting from its link; an unreadable link leads to pasting', async ({
	page,
	seed,
	inspect
}) => {
	await seed();
	await page.goto('/');
	await page.getByLabel('Link to the posting').fill('http://127.0.0.1:9/job');
	await page.getByRole('button', { name: 'Fetch posting' }).click();
	await expect(page.locator('.problem')).toContainText('private network address');
	await expect(page.locator('.problem')).toBeFocused();
	await inspect('analyse-fetch-failed');

	await page.route('**/api/posting/fetch', (route) =>
		route.fulfill({ json: { ok: true, data: 'The fetched posting' } })
	);
	await page.getByLabel('Link to the posting').fill('https://jobs.example/new');
	await page.getByRole('button', { name: 'Fetch posting' }).click();
	await expect(page.getByLabel(text)).toHaveValue('The fetched posting');
	await page.getByRole('button', { name: 'Analyse', exact: true }).click();
	await expect(page.getByRole('link', { name: 'Open the posting' })).toHaveAttribute(
		'href',
		'https://jobs.example/new'
	);
});

test('can be cancelled, and an AI failure can be run again', async ({ page, seed, inspect }) => {
	await seed();
	await page.goto('/');
	await page.getByLabel(text).fill('[[fake:hang]]');
	await page.getByRole('button', { name: 'Analyse', exact: true }).click();
	await expect(page.getByRole('article')).toHaveAttribute('aria-busy', 'true');
	await expect(page.getByRole('status')).toHaveText('Analysing the posting…');
	await inspect('analyse-running');
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.locator('.problem')).toContainText('Cancelled.');
	await expect(page.locator('.problem')).toBeFocused();

	await page.getByLabel(text).fill('[[fake:rate-limited]]');
	await page.getByRole('button', { name: 'Analyse', exact: true }).click();
	await expect(page.locator('.problem')).toContainText('usage limit');
	await inspect('analyse-failed');
	await page.getByLabel(text).fill('A normal posting');
	await page.getByRole('button', { name: 'Run again' }).click();
	await expect(page.getByRole('heading', { name: analysis.company.name })).toBeVisible();
});

test('closing or leaving the page mid-analysis keeps the text for another run', async ({
	page,
	seed
}) => {
	await seed();
	await page.goto('/');
	await page.getByLabel(text).fill('Keep me [[fake:hang]]');
	await page.getByRole('button', { name: 'Analyse', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Analysis interrupted' })).toBeVisible();
	await expect(page.getByLabel(text)).toHaveValue('Keep me [[fake:hang]]');

	await page.getByRole('button', { name: 'Run again' }).click();
	await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
	await page.getByRole('link', { name: 'Records' }).click();
	await page.getByRole('link', { name: 'Analyse', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Analysis interrupted' })).toBeVisible();
});

test('warns when a link was analysed before', async ({ page, seed }) => {
	await seed({ records: [record] });
	await page.goto('/');
	await page.getByLabel('Link to the posting').fill(record.url!);
	await page.getByLabel(text).click();
	await expect(page.getByText('You analysed this link on Dec 1, 2026.')).toBeVisible();
	await page.getByRole('link', { name: 'Open that record' }).click();
	await expect(page).toHaveURL(`/records/${record.id}`);
});

test('without a profile, points to creating one', async ({ page, seed, inspect }) => {
	await seed({ profile: false, draft: { url: '', text: 'A posting', running: false } });
	await page.goto('/');
	await expect(page.getByRole('button', { name: 'Analyse', exact: true })).toBeDisabled();
	await inspect('analyse-no-profile');
	await page.getByRole('link', { name: 'Create your profile' }).click();
	await expect(page).toHaveURL('/profile');
});

test('AI text is shown as text, never as markup', async ({ page, seed }) => {
	const summary = '<img src=x onerror="document.title=\'pwned\'">';
	const hostile = { ...record, analysis: { ...analysis, company: { name: 'X', summary } } };
	await seed({ records: [hostile] });
	await page.goto(`/records/${record.id}`);
	await expect(page.getByText(summary)).toBeVisible();
	await expect(page.locator('article img')).toHaveCount(0);
});

test('the server refuses requests that do not come from the app', async ({ request }) => {
	const send = (headers: Record<string, string>) =>
		request.post('/api/provider/check', { headers, data: { provider: 'claude' } });
	expect((await send({ origin: 'https://evil.example' })).status()).toBe(403);
	expect((await send({ host: 'evil.example' })).status()).toBe(403);
	// SvelteKit's own cross-site check may answer before ours does; either way it is refused.
	expect([403, 415]).toContain((await send({ 'content-type': 'text/plain' })).status());
	expect((await send({})).status()).toBe(200);
});

for (const [how, leave] of [
	['Cancel', (page: Page) => page.getByRole('button', { name: 'Cancel' }).click()],
	['closing the tab', (page: Page) => page.close()],
	['another page', (page: Page) => page.getByRole('link', { name: 'Records' }).click()]
] as const) {
	test(`${how} stops the AI tool itself, not just the page`, async ({ page, seed }) => {
		const id = randomUUID();
		const pidFile = join(tmpdir(), `fake-cli-${id}`);
		await seed();
		await page.goto('/');
		await page.getByLabel(text).fill(`[[fake:hang]] [[pid:${id}]]`);
		await page.getByRole('button', { name: 'Analyse', exact: true }).click();
		await expect.poll(() => existsSync(pidFile)).toBe(true);
		const pid = Number(readFileSync(pidFile, 'utf8'));
		rmSync(pidFile);
		expect(isRunning(pid)).toBe(true);
		await leave(page);
		await expect.poll(() => isRunning(pid)).toBe(false);
	});
}

function isRunning(pid: number) {
	try {
		return process.kill(pid, 0);
	} catch {
		return false;
	}
}
