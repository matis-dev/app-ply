import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analysis, research } from '../tests/samples';
import type { Page } from '@playwright/test';
import { APP, expect, record, test } from './fixtures';

const text = 'Posting text';

test('analyses a pasted posting and saves the record', async ({ page, seed, inspect }) => {
	await page.clock.setFixedTime('2026-12-21T09:00:00Z');
	await seed();
	await page.goto('#/');
	await inspect('analyse-empty');
	await page.getByLabel(text).fill('Senior Frontend Engineer (m/w/d) in Berlin.');
	await page.getByRole('button', { name: 'Analyse posting' }).click();
	await expect(page.getByRole('heading', { name: analysis.company.name })).toBeVisible();
	await expect(page.getByRole('status')).toHaveText('Analysis saved under Applications.');
	await expect(
		page.getByText(`From your profile: ${analysis.fit.strengths[0].evidence}`)
	).toBeVisible();
	await expect(page.getByText(research.findings[1].text)).toBeVisible();
	await expect(page.getByRole('link', { name: 'company.example' })).toHaveAttribute(
		'href',
		research.findings[0].url
	);
	await expect(page).toHaveURL(/#\/records\/[0-9a-f-]{36}$/);
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await expect(page.getByRole('link', { name: 'Write letter' })).toBeVisible();
	const { salary, contact, reference } = analysis.postingFacts!;
	for (const fact of [salary, 'Jan 15, 2027', contact, reference])
		await expect(page.getByRole('definition').getByText(fact, { exact: true })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'The posting asks for' })).toBeVisible();
	for (const item of analysis.asksFor!)
		await expect(page.getByRole('listitem').getByText(item, { exact: true })).toBeVisible();
	await inspect('analyse-result');

	const entry = page.getByRole('link', { name: analysis.company.name });
	await expect(entry).toContainText('Analysed Dec 21, 2026');
	await expect(entry).toContainText('Closes Jan 15, 2027');
	await page.getByRole('link', { name: 'New posting' }).click();
	await expect(page.getByLabel(text)).toBeEmpty();
});

test('says why it cannot start yet', async ({ page, seed }) => {
	await seed();
	await page.goto('#/');
	const analyse = page.getByRole('button', { name: 'Analyse posting' });
	await expect(analyse).toBeDisabled();
	await expect(analyse).toHaveAccessibleDescription(
		'Add a posting first: fetch a link or paste the text.'
	);
	await page.getByLabel(text).fill('A posting');
	await expect(analyse).toBeEnabled();
	await expect(analyse).toHaveAccessibleDescription('');
});

test('shows an analysis that cannot be saved', async ({ page, seed }) => {
	await seed();
	await page.goto('#/');
	await page.evaluate(() => {
		// eslint-disable-next-line @typescript-eslint/unbound-method -- the proxy passes the store on
		IDBObjectStore.prototype.put = new Proxy(IDBObjectStore.prototype.put, {
			apply(put, store: IDBObjectStore, values) {
				if (store.name === 'records') throw new DOMException('full', 'QuotaExceededError');
				return Reflect.apply(put, store, values) as unknown;
			}
		});
	});
	await page.getByLabel(text).fill('Keep this posting');
	await page.getByRole('button', { name: 'Analyse posting' }).click();
	await expect(page.locator('.problem')).toContainText('could not save');
	await expect(page.locator('.problem')).toBeFocused();
	await expect(page.getByText(analysis.verdict.note)).toBeVisible();
	await expect(page.getByLabel(text)).toHaveValue('Keep this posting');
	await expect(page).toHaveURL('#/');
});

test('analyses with Gemini when it is the saved provider', async ({ page, seed }) => {
	await seed({ settings: 'gemini' });
	await page.goto('#/');
	const analyse = page.getByRole('button', { name: 'Analyse posting' });
	// Only the stand-in for Gemini knows this marker, so the failure shows which tool ran.
	await page.getByLabel(text).fill('[[fake:garbage]]');
	await analyse.click();
	await expect(page.locator('.problem')).toContainText('The AI tool stopped with an error');
	await page.getByLabel(text).fill('Senior Frontend Engineer (m/w/d) in Berlin.');
	await page
		.getByRole('button', { name: /^(Analyse posting|Run again)$/ })
		.first()
		.click();
	await expect(page.getByRole('heading', { name: analysis.company.name })).toBeVisible();
	await expect(page.getByRole('status')).toHaveText('Analysis saved under Applications.');
});

test('fetches a posting from its link; an unreadable link leads to pasting', async ({
	page,
	seed,
	inspect,
	answer
}) => {
	await seed();
	await page.goto('#/');
	await page.getByLabel('Link to the posting').fill('http://127.0.0.1:9/job');
	await page.getByRole('button', { name: 'Fetch posting' }).click();
	await expect(page.locator('.problem')).toContainText('private network address');
	await expect(page.locator('.problem')).toBeFocused();
	await inspect('analyse-fetch-failed');

	await answer('posting', { ok: true, data: 'The fetched posting' });
	await page.getByLabel('Link to the posting').fill('https://jobs.example/new');
	await page.getByRole('button', { name: 'Fetch posting' }).click();
	await expect(page.getByLabel(text)).toHaveValue('The fetched posting');
	await page.getByRole('button', { name: 'Analyse posting' }).click();
	await expect(page.getByRole('link', { name: 'Open the posting' })).toHaveAttribute(
		'href',
		'https://jobs.example/new'
	);
});

test('fetching a posting can be cancelled', async ({ page, seed, answer }) => {
	await seed();
	await page.goto('#/');
	await answer('posting', { ok: true, data: 'Too late' }, { hold: true });
	await page.getByLabel(text).fill('My own text');
	await page.getByLabel('Link to the posting').fill('https://jobs.example/slow');
	const fetchButton = page.getByRole('button', { name: 'Fetch posting' });
	const cancel = page.getByRole('button', { name: 'Cancel' });
	await expect(cancel).toHaveCount(0);
	await fetchButton.click();
	await expect(fetchButton).toHaveCount(0);
	await cancel.press('Enter');
	await expect(page.locator('.problem')).toContainText('Cancelled.');
	await expect(page.locator('.problem')).toBeFocused();
	await expect(cancel).toHaveCount(0);
	await expect(fetchButton).toBeEnabled();
	await expect(page.getByLabel(text)).toHaveValue('My own text');
});

test('leaving the page stops fetching, so a late reply does not replace the text', async ({
	page,
	seed,
	answer
}) => {
	await seed();
	await page.goto('#/');
	const release = await answer('posting', { ok: true, data: 'Too late' }, { hold: true });
	await page.getByLabel('Link to the posting').fill('https://jobs.example/slow');
	await page.getByRole('button', { name: 'Fetch posting' }).click();
	await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
	await page.getByRole('link', { name: 'Applications' }).click();
	await page.getByRole('link', { name: 'New posting' }).click();
	await page.getByLabel(text).fill('My own text');
	await release();
	// The late reply would be in the saved draft, which is read when the page opens again.
	await page.getByRole('link', { name: 'Applications' }).click();
	await page.getByRole('link', { name: 'New posting' }).click();
	await expect(page.getByLabel(text)).toHaveValue('My own text');
});

test('can be cancelled, and an AI failure can be run again', async ({ page, seed, inspect }) => {
	await seed();
	await page.goto('#/');
	await page.getByLabel(text).fill('[[fake:hang]]');
	await page.getByRole('button', { name: 'Analyse posting' }).click();
	await expect(page.getByRole('article')).toHaveAttribute('aria-busy', 'true');
	await expect(page.getByRole('status')).toHaveText('Looking up the company…');
	await expect(page.getByRole('heading', { name: 'Looking up the company…' })).toBeVisible();
	await inspect('analyse-running');
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.locator('.problem')).toContainText('Cancelled.');
	await expect(page.locator('.problem')).toBeFocused();

	await page.getByLabel(text).fill('[[fake:rate-limited]]');
	await page.getByRole('button', { name: 'Analyse posting' }).click();
	await expect(page.locator('.problem')).toContainText('usage limit');
	await inspect('analyse-failed');
	await page.getByLabel(text).fill('A normal posting');
	await page.getByRole('button', { name: 'Run again' }).click();
	await expect(page.getByRole('heading', { name: analysis.company.name })).toBeVisible();
});

test('a failed search does not stop the analysis', async ({ page, seed, answer }) => {
	await seed();
	await page.goto('#/');
	await answer('research', { ok: false, code: 'timeout' });
	await page.getByLabel(text).fill('A posting');
	await page.getByRole('button', { name: 'Analyse posting' }).click();
	await expect(page.getByRole('heading', { name: analysis.company.name })).toBeVisible();
	await expect(page.getByText('Based on the posting only.')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Found on the web' })).toHaveCount(0);
});

test('the company lookup can be turned off, and stays off', async ({ page, seed, answer }) => {
	await seed();
	await page.goto('#/');
	const lookUp = page.getByRole('checkbox', { name: 'Look up the company on the web' });
	const promise = page.getByText('what the web says about them');
	await expect(lookUp).toBeChecked();
	await expect(promise).toBeVisible();
	await lookUp.uncheck();
	await expect(promise).toHaveCount(0);
	await page.reload();
	await expect(lookUp).not.toBeChecked();
	// Set up after the reload, which would undo it. A search would now hang, so finishing proves
	// that none was started.
	await answer('research', { ok: true, data: research }, { hold: true });
	await page.getByLabel(text).fill('A posting');
	await page.getByRole('button', { name: 'Analyse posting' }).click();
	await expect(page.getByRole('heading', { name: analysis.company.name })).toBeVisible();
	await expect(page.getByText('Based on the posting only.')).toBeVisible();
});

test('the analysis follows the search, and can be cancelled too', async ({
	page,
	seed,
	answer
}) => {
	await seed();
	await page.goto('#/');
	await answer('research', { ok: true, data: research });
	await page.getByLabel(text).fill('[[fake:hang]]');
	await page.getByRole('button', { name: 'Analyse posting' }).click();
	await expect(page.getByRole('status')).toHaveText('Analysing the posting…');
	await expect(page.getByRole('heading', { name: 'Analysing the posting…' })).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.locator('.problem')).toContainText('Cancelled.');
	await expect(page.locator('.problem')).toBeFocused();
});

for (const how of ['Cancel', 'Applications'] as const) {
	test(`${how} during the search starts no analysis`, async ({ page, seed, answer }) => {
		await seed({ records: [record] });
		await page.goto('#/');
		// Set up before `answer`, whose release puts this counter back and not the original.
		await page.evaluate(() => {
			const connect = chrome.runtime.connectNative.bind(chrome.runtime);
			const counter = { runs: 0 };
			Object.assign(globalThis, { counter });
			chrome.runtime.connectNative = (name) => {
				counter.runs++;
				return connect(name);
			};
		});
		const release = await answer('research', { ok: true, data: research }, { hold: true });
		await page.getByLabel(text).fill('A posting');
		await page.getByRole('button', { name: 'Analyse posting' }).click();
		await expect(page.getByRole('status')).toHaveText('Looking up the company…');
		await page.getByRole(how === 'Cancel' ? 'button' : 'link', { name: how }).click();
		if (how === 'Cancel') await expect(page.locator('.problem')).toContainText('Cancelled.');
		else await expect(page).toHaveURL(/#\/records/);
		await release();
		const runs = await page.evaluate(
			() => (globalThis as unknown as { counter: { runs: number } }).counter.runs
		);
		expect(runs, 'only the search').toBe(1);
	});
}

test('closing or leaving the page mid-analysis keeps the text for another run', async ({
	page,
	seed
}) => {
	await seed();
	await page.goto('#/');
	await page.getByLabel(text).fill('Keep me [[fake:hang]]');
	await page.getByRole('button', { name: 'Analyse posting' }).click();
	await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Analysis interrupted' })).toBeVisible();
	await expect(page.getByLabel(text)).toHaveValue('Keep me [[fake:hang]]');

	await page.getByRole('button', { name: 'Run again' }).click();
	await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
	await page.getByRole('link', { name: 'Applications' }).click();
	await page.getByRole('link', { name: 'New posting' }).click();
	await expect(page.getByRole('heading', { name: 'Analysis interrupted' })).toBeVisible();
});

test('warns when a link was analysed before', async ({ page, seed }) => {
	await seed({ records: [record] });
	await page.goto('#/');
	await page.getByLabel('Link to the posting').fill(`${record.url!}?utm_source=newsletter#apply`);
	await page.getByLabel(text).click();
	await expect(page.getByText('You analysed this link on Dec 1, 2026.')).toBeVisible();
	await page.getByRole('link', { name: 'Open that application' }).click();
	await expect(page).toHaveURL(`#/records/${record.id}`);
});

test('notes a possible match when a new posting has the same title and company under another link', async ({
	page,
	seed
}) => {
	await seed({ records: [record] });
	await page.goto('#/');
	await page.getByLabel('Link to the posting').fill('https://other-board.example/senior-frontend');
	await page.getByLabel(text).fill('Senior Frontend Engineer (m/w/d) in Berlin.');
	await page.getByRole('button', { name: 'Analyse posting' }).click();
	await expect(page).toHaveURL(/#\/records\/[0-9a-f-]{36}$/);
	expect(page.url()).not.toContain(record.id);
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await expect(
		page.getByText('This may be the same job as one you analysed on Dec 1, 2026.')
	).toBeVisible();
	await page.getByRole('link', { name: 'Open that application' }).click();
	await expect(page).toHaveURL(`#/records/${record.id}`);
});

test('without a profile, points to creating one', async ({ page, seed, inspect }) => {
	await seed({ profile: false, draft: { url: '', text: 'A posting', running: false } });
	await page.goto('#/');
	await expect(page.getByRole('button', { name: 'Analyse posting' })).toBeDisabled();
	await inspect('analyse-no-profile');
	await page.getByRole('link', { name: 'Create your profile' }).click();
	await expect(page).toHaveURL('#/profile/text');
});

test('uses a profile saved in a second tab after the page opened', async ({
	page,
	context,
	seed
}) => {
	await seed();
	await page.goto('#/');
	await page.getByLabel(text).fill('A posting');

	const tab = await context.newPage();
	await tab.goto(`${APP}#/profile/text`);
	// Only the run that gets this profile fails, so the failure shows which one was sent.
	await tab.getByRole('textbox', { name: 'Profile text' }).fill('[[fake:rate-limited]]');
	await tab.getByRole('button', { name: 'Save profile' }).click();
	await expect(tab.getByRole('status')).toHaveText('Profile saved.');
	await tab.close();

	await page.getByRole('button', { name: 'Analyse posting' }).click();
	await expect(page.locator('.problem')).toContainText('usage limit');
});

test('starts no run when the profile is gone or cannot be read', async ({ page, seed, answer }) => {
	await seed();
	await page.goto('#/');
	const analyse = page.getByRole('button', { name: 'Analyse posting' });
	const cancel = page.getByRole('button', { name: 'Cancel' });
	// A run would hang here and keep its Cancel button.
	await answer('research', { ok: true, data: research }, { hold: true });
	await page.getByLabel(text).fill('Keep this posting');

	await page.evaluate(() => {
		const get = Reflect.get(IDBObjectStore.prototype, 'get') as (
			this: IDBObjectStore,
			key: IDBValidKey | IDBKeyRange
		) => IDBRequest<unknown>;
		IDBObjectStore.prototype.get = function (key) {
			if (this.name !== 'profile') return get.call(this, key);
			IDBObjectStore.prototype.get = get;
			throw new DOMException('unreadable', 'UnknownError');
		};
	});
	await analyse.click();
	await expect(page.locator('.problem')).toContainText('could not save or read');
	await expect(page.locator('.problem')).toBeFocused();
	await expect(cancel).toHaveCount(0);

	await page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('apply', 1);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(new Error('open failed'));
		});
		const write = db.transaction('profile', 'readwrite');
		write.objectStore('profile').delete('current');
		await new Promise((resolve) => (write.oncomplete = resolve));
		db.close();
	});
	await analyse.click();
	await expect(page.getByRole('status')).toHaveText(
		'You need a profile before you can analyse a posting.'
	);
	await expect(page.getByRole('link', { name: 'Create your profile' })).toBeVisible();
	await expect(analyse).toBeDisabled();
	await expect(cancel).toHaveCount(0);

	await page.reload();
	await expect(page.getByLabel(text)).toHaveValue('Keep this posting');
	await expect(page.getByRole('heading', { name: 'Analysis interrupted' })).toHaveCount(0);
});

test('AI text is shown as text, never as markup', async ({ page, seed }) => {
	const summary = '<img src=x onerror="document.title=\'pwned\'">';
	const hostile = {
		...record,
		analysis: {
			...analysis,
			company: { name: 'X', summary },
			postingFacts: { salary: summary, closes: summary, contact: summary, reference: summary },
			asksFor: [summary]
		},
		research: { findings: [{ text: `Web: ${summary}`, url: 'https://x.example/' }] }
	};
	await seed({ records: [hostile] });
	await page.goto(`#/records/${record.id}`);
	await expect(page.locator('article').getByText(summary, { exact: true })).toBeVisible();
	await expect(page.getByRole('definition').getByText(summary, { exact: true })).toHaveCount(4);
	await expect(
		page.locator('aside').getByRole('listitem').getByText(summary, { exact: true })
	).toBeVisible();
	await expect(page.locator('aside img')).toHaveCount(0);
	await expect(page.getByRole('navigation', { name: 'Applications' })).toContainText('Analysed');
	await expect(page.getByText(`Web: ${summary}`)).toBeVisible();
	await expect(page.locator('article img')).toHaveCount(0);
});

for (const [how, leave] of [
	['Cancel', (page: Page) => page.getByRole('button', { name: 'Cancel' }).click()],
	['closing the tab', (page: Page) => page.close()],
	['another page', (page: Page) => page.getByRole('link', { name: 'Applications' }).click()]
] as const) {
	test(`${how} stops the AI tool itself, not just the page`, async ({ page, seed }) => {
		const id = randomUUID();
		const pidFile = join(tmpdir(), `fake-cli-${id}`);
		await seed();
		await page.goto('#/');
		await page.getByLabel(text).fill(`[[fake:hang]] [[pid:${id}]]`);
		await page.getByRole('button', { name: 'Analyse posting' }).click();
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
