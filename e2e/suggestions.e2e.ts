import type { Page } from '@playwright/test';
import {
	company,
	companyJob,
	criteria,
	jobs,
	received,
	settings,
	suggestions
} from '../tests/samples';
import type { Result } from '../src/lib/errors';
import type { Company, JobList, Suggestions } from '../src/lib/schemas';
import { APP, expect, openJobs, sent, test } from './fixtures';

const storedList: JobList = {
	jobs: jobs.map((job) => ({ ...job, isNew: false })),
	missing: [],
	place: 'Berlin',
	days: 28,
	searchedAt: '2026-12-20T09:00:00.000Z',
	language: 'any'
};

const summary = (page: Page, count: number) =>
	page.getByText(`Companies you follow (${count})`, { exact: true });
const fieldInput = (page: Page) => page.getByLabel('Field or region (optional)');
const suggestButton = (page: Page) => page.getByRole('button', { name: 'Suggest startups' });
const cancelButton = (page: Page) => page.getByRole('button', { name: 'Cancel', exact: true });
const closeButton = (page: Page) => page.getByRole('button', { name: 'Close suggestions' });
const heading = (page: Page) => page.getByRole('heading', { name: 'Suggested startups' });
const status = (page: Page) => page.getByRole('status');

/** Records tasks even after `answer('suggest', ...)` wraps `connectNative`. */
async function recordOutgoing(page: Page) {
	await page.evaluate(() => {
		const tasks =
			(globalThis as unknown as { tasks?: { task: string; body: unknown }[] }).tasks ?? [];
		Object.assign(globalThis, { tasks });
		const connect = chrome.runtime.connectNative.bind(chrome.runtime);
		chrome.runtime.connectNative = (name) => {
			const port = connect(name);
			const send = port.postMessage.bind(port);
			port.postMessage = (message: { task: string; body: unknown }) => {
				tasks.push(message);
				send(message);
			};
			return port;
		};
	});
}

const readCompanies = (page: Page) =>
	page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('apply', 1);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(new Error('open failed'));
		});
		const stored = await new Promise<Company[] | undefined>((resolve) => {
			const req = db.transaction('settings', 'readonly').objectStore('settings').get('companies');
			req.onsuccess = () => resolve(req.result as Company[] | undefined);
		});
		db.close();
		return stored ?? [];
	});

test('shows the running state while suggestions load and passes axe', async ({
	page,
	seed,
	answer,
	inspect
}) => {
	await seed({ jobCriteria: criteria, companies: [company], jobList: storedList });
	await openJobs(page, answer);
	const release = await answer('suggest', { ok: true, data: suggestions }, { hold: true });

	await summary(page, 1).click();
	await expect(fieldInput(page)).toHaveAccessibleDescription(/never your profile/);
	await fieldInput(page).fill('climate tech, Berlin');
	await suggestButton(page).click();

	await expect(heading(page)).toBeVisible();
	await expect(status(page)).toHaveText('Looking for startups. This can take a minute or two…');
	await expect(cancelButton(page)).toBeVisible();
	await inspect('suggestions-running');
	await release();
});

test('shows the result state cleanly and passes axe', async ({ page, seed, answer, inspect }) => {
	await seed({ jobCriteria: criteria, companies: [company], jobList: storedList });
	await openJobs(page, answer);
	await answer('suggest', { ok: true, data: suggestions });

	await summary(page, 1).click();
	await fieldInput(page).fill('climate tech, Berlin');
	await suggestButton(page).click();
	await expect(page.getByRole('checkbox', { name: 'Peec AI' })).toBeVisible();
	await inspect('suggestions-result');
});

test('sends settings, field, and followed names only, shows results, and follows only ticked startups', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria, companies: [company], jobList: storedList });
	await openJobs(page, answer);
	await answer('suggest', { ok: true, data: suggestions });
	await recordOutgoing(page);

	await summary(page, 1).click();
	await fieldInput(page).fill('climate tech, Berlin');
	await suggestButton(page).click();

	await expect(status(page)).toHaveText('3 startups suggested.');
	await expect(cancelButton(page)).toHaveCount(0);

	// Request payload carries settings, field, and followed names only — never the profile.
	const suggestTask = (await sent(page)).find(({ task }) => task === 'suggest')!;
	expect(suggestTask.body).toEqual({
		settings,
		field: 'climate tech, Berlin',
		followed: ['n8n']
	});

	// Note on rankings, source links, job page links, and website links.
	await expect(page.getByText(/Rankings mostly reflect funding and growth/)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Open its job page Peec AI' })).toHaveAttribute(
		'href',
		'https://jobs.ashbyhq.com/peec'
	);
	await expect(
		page.getByRole('link', { name: 'Open its job page Nordlicht Energy GmbH' })
	).toHaveAttribute('href', 'https://job-boards.greenhouse.io/nordlicht-energy');
	await expect(page.getByRole('link', { name: 'Website (varm.earth)' })).toHaveAttribute(
		'href',
		'https://varm.earth'
	);
	await expect(page.getByText('No public job list found.')).toBeVisible();
	await expect(page.getByText('Frontend Engineer')).toBeVisible();

	// Nothing is ticked beforehand, and Follow requires a tick.
	const peecBox = page.getByRole('checkbox', { name: 'Peec AI' });
	const nordlichtBox = page.getByRole('checkbox', { name: 'Nordlicht Energy GmbH' });
	await expect(peecBox).not.toBeChecked();
	await expect(nordlichtBox).not.toBeChecked();
	await expect(peecBox).toHaveAccessibleDescription(/Tracks how brands appear.*12 jobs open now/);
	const followBtn = page.getByRole('button', { name: 'Follow', exact: true });
	await expect(followBtn).toBeDisabled();
	await expect(followBtn).toHaveAccessibleDescription('Tick a company first.');

	// Opening a job keeps the suggestions open.
	await page.getByRole('link', { name: jobs[0].title }).click();
	await expect(heading(page)).toBeVisible();
	await expect(peecBox).toBeVisible();

	// Tick two and follow: only those two are stored, and they leave the suggestions.
	await peecBox.check();
	await expect(page.getByRole('button', { name: 'Follow 1 company' })).toBeEnabled();
	await nordlichtBox.check();
	const followTwo = page.getByRole('button', { name: 'Follow 2 companies' });
	await expect(followTwo).toBeEnabled();
	await followTwo.click();

	await expect(status(page)).toHaveText(
		'Following Peec AI, Nordlicht Energy GmbH. Press Search to find their jobs.'
	);
	await expect(heading(page)).toBeFocused();
	await expect(summary(page, 3)).toBeVisible();
	await expect(peecBox).toHaveCount(0);
	await expect(nordlichtBox).toHaveCount(0);
	// Only VARM (no list) stays, so no Follow button remains.
	await expect(page.getByText('VARM', { exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: /^Follow/ })).toHaveCount(0);

	expect(await readCompanies(page)).toEqual([
		company,
		{ system: 'ashby', slug: 'peec', name: 'Peec AI' },
		{ system: 'greenhouse', slug: 'nordlicht-energy', name: 'Nordlicht Energy GmbH' }
	]);
});

test('removes startups followed in another tab and handles no list with or without website, incomplete lookup, and empty result', async ({
	page,
	context,
	seed,
	answer
}) => {
	const mixed: Suggestions = {
		startups: [
			suggestions.startups[0],
			{
				name: 'VARM',
				about: 'Trains building insulation installers.',
				url: 'https://ranking.example/climate',
				website: 'https://varm.earth'
			},
			{
				name: 'Stealth GmbH',
				about: 'Builds grid sensors.',
				url: 'https://ranking.example/climate'
			}
		],
		complete: false
	};
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer);
	await answer('suggest', { ok: true, data: mixed });

	await summary(page, 0).click();
	await suggestButton(page).click();
	await expect(
		page.locator('.notice', {
			hasText: 'Not every hiring system answered, so a job list may be missing.'
		})
	).toBeVisible();
	await expect(page.getByRole('link', { name: 'Website (varm.earth)' })).toBeVisible();
	await expect(page.getByText('Stealth GmbH')).toBeVisible();
	await expect(page.getByRole('checkbox', { name: 'Peec AI' })).toBeVisible();

	// Follow Peec AI in another tab; returning here removes it live.
	const other = await context.newPage();
	await other.goto(`${APP}#/jobs`);
	await other.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve) => {
			const req = indexedDB.open('apply', 1);
			req.onsuccess = () => resolve(req.result);
		});
		const tx = db.transaction('settings', 'readwrite');
		tx.objectStore('settings').put(
			[{ system: 'ashby', slug: 'peec', name: 'Peec AI' }],
			'companies'
		);
		await new Promise((resolve) => (tx.oncomplete = resolve));
		db.close();
	});
	await other.close();
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));

	await expect(summary(page, 1)).toBeVisible();
	await expect(page.getByRole('checkbox', { name: 'Peec AI' })).toHaveCount(0);
	// No remaining startup has a list, so there is no Follow button.
	await expect(page.getByRole('button', { name: /^Follow/ })).toHaveCount(0);

	// Empty run says so.
	await answer('suggest', { ok: true, data: { startups: [], complete: true } });
	await suggestButton(page).click();
	await expect(status(page)).toHaveText('No new startups found. Try another field or region.');
	await expect(
		page
			.locator('section.suggestions')
			.getByText('No new startups found. Try another field or region.')
	).toBeVisible();
});

test('keeps earlier result, followed companies, and job list unchanged on cancel, failure, and leaving the page', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria, companies: [company], jobList: storedList });
	await openJobs(page, answer);
	await answer('suggest', { ok: true, data: suggestions });

	await summary(page, 1).click();
	await suggestButton(page).click();
	await expect(page.getByRole('checkbox', { name: 'Peec AI' })).toBeVisible();

	// Cancelled second run says so and keeps earlier suggestions.
	const releaseCancelled = await answer(
		'suggest',
		{ ok: true, data: { startups: [], complete: true } },
		{ hold: true }
	);
	await suggestButton(page).click();
	await cancelButton(page).click();
	await expect(status(page)).toHaveText('Suggestion run cancelled.');
	await expect(heading(page)).toBeFocused();
	await expect(page.getByRole('checkbox', { name: 'Peec AI' })).toBeVisible();
	await releaseCancelled();

	// Failed second run shows Problem and keeps earlier suggestions.
	await answer('suggest', { ok: false, code: 'rate-limited' });
	await suggestButton(page).click();
	await expect(page.locator('.problem')).toContainText('usage limit');
	await expect(page.locator('.problem')).toBeFocused();
	await expect(page.getByRole('checkbox', { name: 'Peec AI' })).toBeVisible();

	// Leaving Find jobs during a run leaves followed companies and job list unchanged, and drops suggestions.
	const releaseLeaving = await answer('suggest', { ok: true, data: suggestions }, { hold: true });
	await suggestButton(page).click();
	await page.getByRole('link', { name: 'New posting' }).click();
	await expect(page).toHaveURL('#/');
	await releaseLeaving();

	await page.getByRole('link', { name: 'Find jobs' }).click();
	await expect(heading(page)).toHaveCount(0);
	await expect(summary(page, 1)).toBeVisible();
	await expect(page.getByRole('link', { name: jobs[0].title })).toBeVisible();
	expect(await readCompanies(page)).toEqual([company]);
});

test('enforces the 20-company limit when 19 are followed, handles concurrent tab filling, and reports storage errors', async ({
	page,
	context,
	seed,
	answer
}) => {
	const nineteen: Company[] = Array.from({ length: 19 }, (_, index) => ({
		system: 'ashby',
		slug: `co-${index}`,
		name: `Co ${index}`
	}));
	await seed({ jobCriteria: criteria, companies: nineteen });
	await openJobs(page, answer);
	await answer('suggest', { ok: true, data: suggestions });

	await summary(page, 19).click();
	await suggestButton(page).click();

	const peecBox = page.getByRole('checkbox', { name: 'Peec AI' });
	const nordlichtBox = page.getByRole('checkbox', { name: 'Nordlicht Energy GmbH' });
	await peecBox.check();
	await nordlichtBox.check();

	const followTwo = page.getByRole('button', { name: 'Follow 2 companies' });
	await expect(followTwo).toBeDisabled();
	await expect(followTwo).toHaveAccessibleDescription('You can follow 1 more.');

	// Uncheck one, then simulate a storage error when saving.
	await nordlichtBox.uncheck();
	const followOne = page.getByRole('button', { name: 'Follow 1 company' });
	await expect(followOne).toBeEnabled();
	await page.evaluate(() => {
		const put = Reflect.get(IDBObjectStore.prototype, 'put') as (
			this: IDBObjectStore,
			value: unknown,
			key?: IDBValidKey
		) => IDBRequest<IDBValidKey>;
		(globalThis as Record<string, unknown>).__origSettingsPut = put;
		IDBObjectStore.prototype.put = function (value: unknown, key) {
			if (this.name === 'settings') throw new DOMException('full', 'QuotaExceededError');
			return put.call(this, value, key);
		};
	});
	await followOne.click();
	await expect(page.locator('.problem')).toContainText('could not save or read');
	await expect(page.locator('.problem')).toBeFocused();
	await page.evaluate(() => {
		IDBObjectStore.prototype.put = (globalThis as Record<string, unknown>)
			.__origSettingsPut as typeof IDBObjectStore.prototype.put;
	});

	// Another tab fills the 20th slot before Follow is pressed.
	const other = await context.newPage();
	await other.goto(`${APP}#/jobs`);
	await other.evaluate(async (existing) => {
		const db = await new Promise<IDBDatabase>((resolve) => {
			const req = indexedDB.open('apply', 1);
			req.onsuccess = () => resolve(req.result);
		});
		const tx = db.transaction('settings', 'readwrite');
		tx.objectStore('settings').put(
			[...existing, { system: 'ashby', slug: 'twentieth', name: 'Twentieth' }],
			'companies'
		);
		await new Promise((resolve) => (tx.oncomplete = resolve));
		db.close();
	}, nineteen);
	await other.close();

	await followOne.click();
	await expect(
		page.locator('.notice', {
			hasText: 'Could not follow Peec AI: you can follow up to 20 companies.'
		})
	).toBeVisible();
	await expect(summary(page, 20)).toBeVisible();
});

test('shows markup in startup name, sentence, and titles as plain text, and allows a job search during a run', async ({
	page,
	seed,
	answer
}) => {
	const hostile = '<img src=x onerror="document.title=\'pwned\'"><script>alert(1)</script>';
	const hostileResult: Result<Suggestions> = {
		ok: true,
		data: {
			startups: [
				{
					name: hostile,
					about: `About ${hostile}`,
					url: 'https://ranking.example/list',
					list: { system: 'ashby', slug: 'safe', open: 1, titles: [`Role ${hostile}`] }
				}
			],
			complete: true
		}
	};
	await seed({ profile: false, jobCriteria: criteria });
	await openJobs(page, answer, {
		reply: {
			ok: true,
			data: { jobs: [companyJob], missing: [], received, place: 'Berlin', days: 28 }
		}
	});
	const release = await answer('suggest', hostileResult, { hold: true });

	await summary(page, 0).click();
	await suggestButton(page).click();
	await expect(heading(page)).toBeVisible();

	// Run a job search while suggestions are still loading.
	await page.getByRole('button', { name: 'Search', exact: true }).click();
	await expect(status(page)).toHaveText('Jobs found: 1.');
	await expect(page.getByRole('link', { name: companyJob.title })).toBeVisible();

	await release();
	await expect(page.getByText(`About ${hostile}`)).toBeVisible();
	await expect(page.getByText(`Role ${hostile}`)).toBeVisible();
	await expect(page.locator('main img, main script')).toHaveCount(0);
	expect(await page.title()).not.toBe('pwned');
});

test('works with the keyboard alone and restores focus after following and on close', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer);
	await answer('suggest', { ok: true, data: suggestions });
	await recordOutgoing(page);

	await summary(page, 0).focus();
	await page.keyboard.press('Enter');
	await fieldInput(page).focus();
	await page.keyboard.type('climate tech');
	// Enter in the field starts suggest and never a job search.
	await page.keyboard.press('Enter');
	await expect(status(page)).toHaveText('3 startups suggested.');
	expect((await sent(page)).map(({ task }) => task)).toEqual(['suggest']);

	// Space ticks a startup, Enter follows, and focus moves to the heading.
	const peecBox = page.getByRole('checkbox', { name: 'Peec AI' });
	await peecBox.focus();
	await page.keyboard.press('Space');
	await expect(peecBox).toBeChecked();
	const followBtn = page.getByRole('button', { name: 'Follow 1 company' });
	await followBtn.focus();
	await page.keyboard.press('Enter');
	await expect(heading(page)).toBeFocused();

	// Closing while the box is open returns focus to the field.
	await closeButton(page).focus();
	await page.keyboard.press('Enter');
	await expect(heading(page)).toHaveCount(0);
	await expect(fieldInput(page)).toBeFocused();

	// Run again, close the Companies box, then close suggestions → focus goes to the job list heading.
	await page.keyboard.press('Enter');
	await expect(heading(page)).toBeVisible();
	await summary(page, 1).click();
	await closeButton(page).focus();
	await page.keyboard.press('Enter');
	await expect(page.locator('#list-title')).toBeFocused();
});

test('fits a 360 px screen without sideways scrolling', async ({ page, seed, answer }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer);
	await answer('suggest', { ok: true, data: suggestions });

	await summary(page, 0).click();
	await suggestButton(page).click();
	await expect(page.getByRole('checkbox', { name: 'Peec AI' })).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
