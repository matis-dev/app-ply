import type { Page } from '@playwright/test';
import { company, companyJob, criteria, greenhouseJob, jobs, received } from '../tests/samples';
import type { Result } from '../src/lib/errors';
import type { Company, CompanyPreview, Found } from '../src/lib/schemas';
import { APP, answer as answerOn, expect, openJobs, sent, test } from './fixtures';

const [agencyJob] = jobs;
const allSystems: Company[] = [
	company,
	{ system: 'personio', slug: 'personio', name: 'Personio' },
	{ system: 'greenhouse', slug: 'n26', name: 'N26' },
	{ system: 'recruitee', slug: 'bunq', name: 'bunq' }
];
const preview: Result<CompanyPreview> = {
	ok: true,
	data: {
		open: 75,
		titles: [
			'Software Engineer',
			'Senior Product Engineer',
			'Staff Platform Engineer',
			'Engineering Manager',
			'Product Designer'
		]
	}
};
const found = (change: Partial<Found> = {}): Result<Found> => ({
	ok: true,
	data: {
		jobs: [companyJob, agencyJob],
		missing: [],
		received,
		followed: { missing: [], received: 5 },
		place: 'Berlin',
		days: 28,
		...change
	}
});

const summary = (page: Page, count: number) =>
	page.getByText(`Companies you follow (${count})`, { exact: true });
const urlField = (page: Page) => page.getByLabel("Link to a company's job page");
const showButton = (page: Page) => page.getByRole('button', { name: 'Show open jobs' });
const nameField = (page: Page) => page.getByLabel('Company name');
const followButton = (page: Page) => page.getByRole('button', { name: 'Follow', exact: true });
const cancelButton = (page: Page) => page.getByRole('button', { name: 'Cancel', exact: true });
const searchButton = (page: Page) => page.getByRole('button', { name: 'Search', exact: true });
const status = (page: Page) => page.getByRole('status');
const tasks = async (page: Page) => (await sent(page)).map(({ task }) => task);

test('previews open jobs, follows under a corrected name, and Cancel follows nothing', async ({
	page,
	seed,
	answer,
	inspect
}) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer, { companyReply: preview });
	await summary(page, 0).click();
	await expect(urlField(page)).toHaveAccessibleDescription(
		/Ashby, Personio, Greenhouse, or Recruitee/
	);
	await expect(page.getByText('https://jobs.ashbyhq.com/n8n')).toBeVisible();

	await urlField(page).fill('https://jobs.ashbyhq.com/n8n');
	await showButton(page).click();
	const heading = page.getByRole('heading', { name: '75 jobs open now' });
	await expect(heading).toBeVisible();
	await expect(heading).toBeFocused();
	await expect(nameField(page)).toHaveValue('n8n');
	// Not followed yet.
	await expect(summary(page, 0)).toBeVisible();
	await inspect('companies-preview');

	// Cancel follows nothing and returns focus to the link field.
	await cancelButton(page).click();
	await expect(heading).toHaveCount(0);
	await expect(summary(page, 0)).toBeVisible();
	await expect(urlField(page)).toBeFocused();

	// Show again and follow under a corrected display name.
	await showButton(page).click();
	await expect(heading).toBeFocused();
	await nameField(page).fill('n8n GmbH');
	await followButton(page).click();
	await expect(status(page)).toHaveText('Following n8n GmbH.');
	await expect(summary(page, 1)).toBeVisible();
	await expect(urlField(page)).toBeFocused();
	await expect(urlField(page)).toHaveValue('');
	await expect(page.getByRole('button', { name: 'Stop following n8n GmbH' })).toBeVisible();
});

test('follows one company per system and sends the matching task', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer, { companyReply: preview });
	await summary(page, 0).click();

	const links: [string, { system: string; slug: string }][] = [
		['https://jobs.ashbyhq.com/n8n', { system: 'ashby', slug: 'n8n' }],
		['https://personio.jobs.personio.de', { system: 'personio', slug: 'personio' }],
		['https://job-boards.greenhouse.io/n26', { system: 'greenhouse', slug: 'n26' }],
		['https://bunq.recruitee.com', { system: 'recruitee', slug: 'bunq' }]
	];
	for (const [index, [link, expected]] of links.entries()) {
		await urlField(page).fill(link);
		await showButton(page).click();
		await expect(page.getByRole('heading', { name: '75 jobs open now' })).toBeFocused();
		await followButton(page).click();
		await expect(status(page)).toHaveText(`Following ${expected.slug}.`);
		await expect(summary(page, index + 1)).toBeVisible();
		// The hint stays after the first follow, or only an error would name the systems.
		await expect(page.getByText(/Ashby, Personio, Greenhouse, or Recruitee/)).toBeVisible();
	}
	const companyTasks = (await sent(page)).filter(({ task }) => task === 'company');
	expect(companyTasks.map(({ body }) => body)).toEqual(links.map(([, expected]) => expected));
});

test('the form counts a company as asked right after following it, and not after stopping', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer, { companyReply: preview });
	const plan = page.getByRole('list', { name: 'This search asks' }).getByRole('listitem');
	const followed = plan.filter({ hasText: 'you follow' });
	const follow = async (link: string) => {
		await urlField(page).fill(link);
		await showButton(page).click();
		await followButton(page).click();
	};
	await expect(plan.first()).toBeVisible();
	await expect(followed).toHaveCount(0);

	await summary(page, 0).click();
	await follow('https://jobs.ashbyhq.com/n8n');
	await expect(followed).toHaveText(['1 company you follow']);
	await follow('https://bunq.recruitee.com');
	await expect(followed).toHaveText(['2 companies you follow']);

	await page.getByRole('button', { name: 'Stop following n8n' }).click();
	await expect(followed).toHaveText(['1 company you follow']);
	await page.getByRole('button', { name: 'Stop following bunq' }).click();
	await expect(followed).toHaveCount(0);
});

test('refuses unsupported links and unusual names without starting a task', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer, { companyReply: preview });
	await summary(page, 0).click();
	for (const bad of [
		'https://jobs.ashbyhq.com.evil.example/n8n',
		'https://n8n.io/careers',
		'https://jobs.ashbyhq.com/a%2Fb',
		'https://a.b.jobs.personio.de',
		'https://evil.example/.jobs.personio.de/',
		'https://boards.greenhouse.io/embed/job_board?for=n26',
		'https://a_b.recruitee.com',
		'https://x@evil.example'
	]) {
		await urlField(page).fill(bad);
		await showButton(page).click();
		await expect(page.locator('.problem')).toContainText('https://jobs.ashbyhq.com/n8n');
		await expect(page.locator('.problem')).toContainText('https://personio.jobs.personio.de');
		await expect(page.locator('.problem')).toBeFocused();
		await expect(urlField(page)).toHaveValue(bad);
	}
	expect(await tasks(page)).toEqual([]);
});

test('handles a failed preview, no open jobs, already followed, and the 20-company limit', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer, {
		companyReply: { ok: false, code: 'company-unreachable' }
	});
	await summary(page, 0).click();
	await urlField(page).fill('https://jobs.ashbyhq.com/gone');
	await showButton(page).click();
	await expect(page.locator('.problem')).toContainText('Check the link, then try again.');
	await expect(page.locator('.problem')).toBeFocused();

	// Empty list (0 open jobs) can still be followed.
	await answer('company', { ok: true, data: { open: 0, titles: [] } });
	await urlField(page).fill('https://jobs.ashbyhq.com/langfuse');
	await showButton(page).click();
	await expect(page.getByRole('heading', { name: 'No jobs open now.' })).toBeFocused();
	await followButton(page).click();
	await expect(status(page)).toHaveText('Following langfuse.');

	// Already followed (case-insensitive) starts no request.
	const beforeCount = (await sent(page)).length;
	await urlField(page).fill('https://jobs.ashbyhq.com/LANGFUSE');
	await showButton(page).click();
	await expect(status(page)).toHaveText('You already follow langfuse.');
	await expect(page.locator('.notice', { hasText: 'You already follow langfuse.' })).toBeVisible();
	expect((await sent(page)).length).toBe(beforeCount);

	// 20-company limit disables the button with the reason beside it.
	const twenty = Array.from({ length: 20 }, (_, index) => ({
		system: 'ashby' as const,
		slug: `co-${index}`,
		name: `Co ${index}`
	}));
	await seed({ jobCriteria: criteria, companies: twenty });
	await openJobs(page, answer, { companyReply: preview });
	await summary(page, 20).click();
	await expect(showButton(page)).toBeDisabled();
	await expect(showButton(page)).toHaveAccessibleDescription(/up to 20 companies/);
});

test('sends followed companies, shows source, jobs received, missing company, and compares old jobs first', async ({
	page,
	seed,
	answer,
	inspect
}) => {
	const deepl = { system: 'ashby' as const, slug: 'DeepL', name: 'DeepL' };
	const [, webJob] = jobs;
	await seed({ jobCriteria: criteria, companies: [company, deepl] });
	await openJobs(page, answer, {
		reply: found({
			jobs: [agencyJob, webJob, companyJob],
			followed: { missing: ['DeepL'], received: 5 }
		})
	});
	await searchButton(page).click();
	await expect(status(page)).toHaveText('Comparison done.');

	const allSent = await sent(page);
	const jobsTask = allSent.find(({ task }) => task === 'jobs')!;
	expect(jobsTask.body).toMatchObject({ companies: [company, deepl] });
	expect(JSON.stringify(jobsTask.body)).not.toMatch(/TypeScript|excluded|language/);

	const sources = page.locator('details', { hasText: 'Sources that answered in full: 4 of 5.' });
	await sources.locator('summary').click();
	const row = sources.getByRole('listitem').filter({ hasText: '2 companies you follow' });
	await expect(row).toContainText('5 received, 1 in your list. Only part of the answer arrived.');
	await sources.locator('summary').click();
	await expect(
		page.locator('.notice', {
			hasText: 'No answer from DeepL. Jobs from there may be missing.'
		})
	).toBeVisible();

	const jobLink = page.getByRole('link', { name: companyJob.title });
	await expect(jobLink).toContainText("n8n's job page");
	await jobLink.click();
	const sourceLink = page.getByRole('link', {
		name: "Open on n8n's job page (jobs.ashbyhq.com)"
	});
	await expect(sourceLink).toHaveAttribute('href', companyJob.url);
	await inspect('companies-found');

	// A 3-month-old followed job is among the first 25 compared even with 26 newer board jobs.
	const olderFollowed = { ...companyJob, id: 'ashby-old-1', title: 'Old Followed Engineer' };
	const manyBoard = Array.from({ length: 26 }, (_, index) => ({
		...agencyJob,
		id: `jobicy-${index}`,
		url: `https://jobicy.com/jobs/${index}`,
		title: `Board Engineer ${index}`,
		published: '2026-12-20',
		text: 'Build web applications with React and TypeScript.'
	}));
	await openJobs(page, answer, {
		reply: found({
			jobs: [...manyBoard, olderFollowed],
			followed: { missing: [], received: 1 }
		})
	});
	await searchButton(page).click();
	await expect(status(page)).toContainText('Some jobs could not be compared.');
	const matchTask = (await sent(page)).find(({ task }) => task === 'match')!;
	expect(JSON.stringify(matchTask.body)).toContain(olderFollowed.title);
});

test('shows a followed company site in its link, and names missing companies from two systems', async ({
	page,
	seed,
	answer
}) => {
	await seed({ profile: false, jobCriteria: criteria, companies: allSystems });
	await openJobs(page, answer, {
		reply: found({
			jobs: [greenhouseJob, companyJob, agencyJob],
			followed: { missing: ['Personio', 'bunq'], received: 6 }
		})
	});
	await searchButton(page).click();
	await expect(
		page.locator('.notice', {
			hasText: 'No answer from Personio, bunq. Jobs from there may be missing.'
		})
	).toBeVisible();

	await page.getByRole('link', { name: greenhouseJob.title }).click();
	const n26Link = page.getByRole('link', { name: "Open on N26's job page (n26.com)" });
	await expect(n26Link).toHaveAttribute('href', greenhouseJob.url);

	await page.getByRole('link', { name: agencyJob.title }).click();
	const boardLink = page.getByRole('link', { name: 'Open on Bundesagentur für Arbeit' });
	await expect(boardLink).toHaveAttribute('href', agencyJob.url);
});

test('dismisses, undoes, and hands a followed job with its corrected name to New posting', async ({
	page,
	seed,
	answer
}) => {
	const renamed = { ...companyJob, company: 'n8n GmbH' };
	await seed({
		profile: false,
		jobCriteria: criteria,
		companies: [{ ...company, name: 'n8n GmbH' }]
	});
	await openJobs(page, answer, { reply: found({ jobs: [renamed, agencyJob] }) });
	await searchButton(page).click();
	await expect(status(page)).toContainText('Jobs found: 2.');

	await page.getByRole('link', { name: renamed.title }).click();
	await page.getByRole('button', { name: 'Dismiss' }).click();
	await expect(status(page)).toHaveText(`Dismissed: ${renamed.title}`);
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(renamed.title);

	await page.getByRole('button', { name: 'Analyse this job' }).click();
	await expect(page).toHaveURL('#/');
	await expect(page.getByLabel('Link to the posting (optional)')).toHaveValue(renamed.url);
	await expect(page.getByLabel('Posting text')).toHaveValue(
		`${renamed.title}\nn8n GmbH\n${renamed.place}\n\n${renamed.text}`
	);
});

test('reads companies from storage at search time after stopping in another tab', async ({
	page,
	context,
	seed,
	answer
}) => {
	await seed({ profile: false, jobCriteria: criteria, companies: [company] });
	await openJobs(page, answer, { reply: found({ jobs: [agencyJob], followed: undefined }) });

	const other = await context.newPage();
	await other.goto(`${APP}#/jobs`);
	await other.getByText('Companies you follow (1)', { exact: true }).click();
	await other.getByRole('button', { name: 'Stop following n8n' }).click();
	await expect(other.getByRole('status')).toHaveText('Stopped following n8n.');
	await other.close();

	// Search in the already-open tab without reloading: n8n must not be asked.
	await searchButton(page).click();
	await expect(status(page)).toHaveText('Jobs found: 1.');
	const jobsTask = (await sent(page)).find(({ task }) => task === 'jobs')!;
	expect(jobsTask.body).not.toHaveProperty('companies');
	await expect(summary(page, 0)).toBeVisible();
});

test('ignores a stale preview reply after a newer request or after leaving the page', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer);
	await summary(page, 0).click();

	const releaseFirst = await answer(
		'company',
		{ ok: true, data: { open: 10, titles: ['Stale Role'] } },
		{ hold: true }
	);
	await urlField(page).fill('https://jobs.ashbyhq.com/first');
	await showButton(page).click();
	await expect(status(page)).toHaveText('Reading the job page…');

	// Start a newer request before the first answers.
	await answer('company', { ok: true, data: { open: 2, titles: ['Fresh Role'] } });
	await urlField(page).fill('https://jobs.ashbyhq.com/second');
	await showButton(page).click();
	await expect(page.getByRole('heading', { name: '2 jobs open now' })).toBeVisible();
	await expect(page.getByText('Fresh Role')).toBeVisible();

	await releaseFirst();
	await expect(page.getByText('Stale Role')).toHaveCount(0);
	await expect(page.getByText('Fresh Role')).toBeVisible();

	// Leaving the page while a preview is in flight causes no error when it settles.
	const releaseSecond = await answer('company', preview, { hold: true });
	await urlField(page).fill('https://jobs.ashbyhq.com/third');
	await showButton(page).click();
	await page.getByRole('link', { name: 'New posting' }).click();
	await expect(page).toHaveURL('#/');
	await releaseSecond();
	await expect(page.locator('.problem')).toHaveCount(0);
});

test('shows markup in preview titles and followed jobs as text, never HTML', async ({
	page,
	seed,
	answer
}) => {
	const hostile = '<img src=x onerror="document.title=\'hacked\'"><script>steal()</script>';
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer, {
		companyReply: { ok: true, data: { open: 1, titles: [hostile] } }
	});
	await summary(page, 0).click();
	await urlField(page).fill('https://jobs.ashbyhq.com/n8n');
	await showButton(page).click();
	await expect(page.getByText(hostile)).toBeVisible();
	await expect(page.locator('main img, main script')).toHaveCount(0);
	expect(await page.title()).not.toBe('hacked');

	await seed({ profile: false, jobCriteria: criteria, companies: [{ ...company, name: hostile }] });
	await openJobs(page, answer, {
		reply: found({ followed: { missing: [hostile], received: 0 } })
	});
	await searchButton(page).click();
	await expect(page.locator('summary', { hasText: `No answer from ${hostile}.` })).toBeVisible();
	await expect(page.locator('main img, main script')).toHaveCount(0);
	expect(await page.title()).not.toBe('hacked');
});

test('backup brings followed companies from all four systems to an empty browser', async ({
	page,
	seed,
	answer,
	otherPage: other
}) => {
	await seed({ jobCriteria: criteria, companies: allSystems });
	await openJobs(page, answer);
	await page.goto('#/settings');
	const waiting = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download backup' }).click();
	const file = await (await waiting).path();

	await other.goto('#/setup');
	// By then the app has created its stores. Opened earlier, the database would stay without them.
	await other.getByRole('heading', { level: 1 }).waitFor();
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
	await other.getByLabel('Restore from a backup file').setInputFiles(file);
	await other.getByRole('button', { name: 'Replace with backup' }).click();
	await expect(other.getByRole('status')).toHaveText('Backup restored.');

	await openJobs(other, (task, result, options) => answerOn(other, task, result, options));
	await expect(summary(other, 4)).toBeVisible();
	await summary(other, 4).click();
	for (const { name } of allSystems)
		await expect(other.getByRole('button', { name: `Stop following ${name}` })).toBeVisible();
});

test('works with the keyboard alone and returns focus after every action', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer, { companyReply: preview });
	await summary(page, 0).focus();
	await page.keyboard.press('Enter');
	await urlField(page).focus();
	await page.keyboard.type('https://jobs.ashbyhq.com/n8n');
	// Enter in the link field asks Ashby and never starts a Search.
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { name: '75 jobs open now' })).toBeFocused();
	expect(await tasks(page)).toEqual(['company']);

	// Enter in the Company name field follows and returns focus to the link field.
	await nameField(page).focus();
	await page.keyboard.press('Enter');
	await expect(status(page)).toHaveText('Following n8n.');
	await expect(urlField(page)).toBeFocused();

	// Stop following with keyboard returns focus to the link field.
	await page.getByRole('button', { name: 'Stop following n8n' }).focus();
	await page.keyboard.press('Enter');
	await expect(status(page)).toHaveText('Stopped following n8n.');
	await expect(urlField(page)).toBeFocused();
});

test('fits a 360 px screen without sideways scrolling', async ({ page, seed, answer }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await seed({ jobCriteria: criteria, companies: [company] });
	await openJobs(page, answer, { companyReply: preview });
	await summary(page, 1).click();
	await urlField(page).fill('https://jobs.ashbyhq.com/deepl');
	await showButton(page).click();
	await expect(page.getByRole('heading', { name: '75 jobs open now' })).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
