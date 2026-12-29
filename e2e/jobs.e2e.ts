import type { Page } from '@playwright/test';
import { company, companyJob, criteria, jobs } from '../tests/samples';
import type { Found, Job, JobList, JobTexts } from '../src/lib/schemas';
import type { Result } from '../src/lib/errors';
import { APP, answer as answerOn, expect, openJobs, record, sent, test } from './fixtures';

const [agencyJob, webJob, sapJob] = jobs;
const text = 'Wir suchen dich für unser Team in Berlin. Du baust mit uns die Oberfläche.';
const texts: JobTexts = [{ id: agencyJob.id, text }];
const found = (change: Partial<Found> = {}): Result<Found> => ({
	ok: true,
	data: { jobs, missing: [], place: 'Berlin', days: 28, ...change }
});
const list = (change: Partial<JobList> = {}): JobList => ({
	jobs: jobs.map((job) => ({ text, ...job, isNew: false })),
	missing: [],
	place: 'Berlin',
	days: 28,
	searchedAt: '2026-12-20T09:00:00.000Z',
	language: 'any',
	...change
});
const tasks = async (page: Page) => (await sent(page)).map(({ task }) => task);
const search = (page: Page) => page.getByRole('button', { name: 'Search', exact: true });
const link = (page: Page, job: Job) => page.getByRole('link', { name: job.title });
const status = (page: Page) => page.getByRole('status');
const compare = (page: Page) => page.getByRole('checkbox', { name: 'Compare with my profile' });
/** The line above the list, which opens into one row for each source. */
const line = (page: Page) => page.locator('main details summary', { hasText: 'Sources that' });
const row = (page: Page, name: string) =>
	page
		.getByRole('region', { name: 'Jobs found' })
		.getByRole('listitem')
		.filter({ has: page.getByText(name, { exact: true }) });
const plan = (page: Page) => page.getByRole('list', { name: 'This search asks' });
const storedSetting = (page: Page, key: string) =>
	page.evaluate(async (name) => {
		const db = await new Promise<IDBDatabase>((resolve) => {
			const request = indexedDB.open('apply', 1);
			request.onsuccess = () => resolve(request.result);
		});
		const read = db.transaction('settings').objectStore('settings').get(name);
		await new Promise((resolve) => (read.onsuccess = resolve));
		db.close();
		return read.result as unknown;
	}, key);

test('first visit: starts from the CV and sends nothing by itself', async ({
	page,
	seed,
	answer,
	inspect
}) => {
	await seed({ cvDetails: true });
	await openJobs(page, answer);
	await expect(page.getByLabel('Job titles, one per line')).toHaveValue('Senior Web Engineer');
	await expect(page.getByLabel('City or postcode')).toHaveValue('10115 Berlin');
	await expect(page.getByRole('heading', { name: 'What a search does' })).toBeVisible();
	expect(await tasks(page)).toEqual([]);
	await inspect('jobs-first');
});

test('searches, compares, and hands a job to New posting', async ({
	page,
	seed,
	answer,
	inspect
}) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer);
	await search(page).click();
	await expect(status(page)).toHaveText('Comparison done.');
	expect(await tasks(page)).toEqual(['jobs', 'jobTexts', 'match']);
	const [asked, , match] = await sent(page);
	expect(JSON.stringify(asked.body)).not.toMatch(/TypeScript|excluded|language/);
	expect(JSON.stringify(match.body)).toContain('TypeScript, React');
	for (const [name, job] of [
		['Good fit', agencyJob],
		['Possible', webJob],
		['Poor fit', sapJob]
	] as const) {
		const group = page.getByRole('list', { name });
		await expect(group.getByRole('link')).toHaveCount(1);
		await expect(group.getByRole('link')).toContainText(job.title);
	}
	await expect(link(page, agencyJob)).toContainText('Some home office possible · 4 km away');
	await expect(link(page, agencyJob)).toContainText('Bundesagentur für Arbeit');

	await link(page, agencyJob).click();
	await expect(page).toHaveURL(`#/jobs/${agencyJob.id}`);
	const title = page.getByRole('heading', { level: 1 });
	await expect(title).toHaveText(agencyJob.title);
	await expect(title).toBeFocused();
	await expect(page.getByRole('link', { name: /^Open on/ })).toHaveAttribute('href', agencyJob.url);
	await inspect('jobs-compared');

	await page.getByRole('button', { name: 'Analyse this job' }).click();
	await expect(page).toHaveURL('#/');
	await expect(page.getByLabel('Link to the posting (optional)')).toHaveValue(agencyJob.url);
	await expect(page.getByLabel('Posting text')).toHaveValue(
		`${agencyJob.title}\n${agencyJob.company}\n${agencyJob.place}\n\n${text}`
	);
	await expect(page.getByRole('button', { name: 'Analyse posting' })).toBeEnabled();
});

test('says why it cannot search yet', async ({ page, seed, answer }) => {
	await seed();
	await openJobs(page, answer);
	const titles = page.getByLabel('Job titles, one per line');
	const place = page.getByRole('checkbox', { name: 'Around a place in Germany' });
	const reason = (why: string | RegExp) => expect(search(page)).toHaveAccessibleDescription(why);
	await expect(search(page)).toBeDisabled();
	await reason('Add a job title first.');
	await titles.fill('a\nb\nc\nd');
	await reason('Use at most three job titles.');
	await titles.fill('a'.repeat(101));
	await reason('Enter a city or postcode.');
	await place.uncheck();
	await reason('Choose where to look.');
	await page.getByRole('checkbox', { name: 'Remote in Europe' }).check();
	await reason(/^One of the entries is too long/);
	await titles.fill('Developer\n\n');
	await expect(search(page)).toBeEnabled();
	await reason('');
});

test('the form names who the next search asks, and why others are left out', async ({
	page,
	seed,
	answer
}) => {
	await seed({ profile: false, jobCriteria: { ...criteria, remoteGermany: false } });
	await openJobs(page, answer);
	const [ba, ...remote] = ['Bundesagentur für Arbeit', 'Himalayas', 'Jobicy'];
	const asked = plan(page).getByRole('listitem');
	const box = (name: string) => page.getByRole('checkbox', { name });
	await expect(asked).toHaveText([ba]);
	await expect(page.getByText('Not asked: Himalayas, Jobicy. They only list')).toBeVisible();

	await box('Remote in Germany').check();
	await expect(asked).toHaveText([ba, ...remote]);
	await expect(page.getByText('Not asked:')).toHaveCount(0);

	await box('Remote in Germany').uncheck();
	await box('Remote in Europe').check();
	await box('Around a place in Germany').uncheck();
	await expect(asked).toHaveText(remote);
	await expect(page.getByText(`Not asked: ${ba}. It lists jobs in Germany`)).toBeVisible();

	// What the form names is what the search then asks.
	await search(page).click();
	await expect(line(page)).toContainText('2 of 2');
	await line(page).click();
	for (const name of remote) await expect(row(page, name)).toBeVisible();
	await expect(row(page, ba)).toHaveCount(0);

	await box('Remote in Europe').uncheck();
	await expect(plan(page)).toHaveCount(0);
	await expect(search(page)).toHaveAccessibleDescription('Choose where to look.');
});

test('shows what each source gets during a search, and what it brought afterwards', async ({
	page,
	seed,
	answer,
	inspect
}) => {
	await seed({
		profile: false,
		jobCriteria: { ...criteria, hours: 'full' },
		companies: [company]
	});
	await openJobs(page, answer);
	const release = await answer(
		'jobs',
		found({
			jobs: [agencyJob, webJob, companyJob],
			missing: ['jobicy'],
			received: {
				arbeitsagentur: { count: 118, more: false },
				himalayas: { count: 60, more: true }
			},
			followed: { missing: [], received: 31 },
			days: 14
		}),
		{ hold: true }
	);
	await search(page).click();
	const ba = row(page, 'Bundesagentur für Arbeit');
	const companies = row(page, '1 company you follow');
	await expect(ba).toContainText('Asking…');
	await expect(ba).toContainText(
		'Frontend Developer · 10115 Berlin, 25 km · All of Germany · Full-time · Last 28 days'
	);
	await expect(row(page, 'Jobicy')).toContainText('Frontend Developer · Open to Germany');
	await expect(row(page, 'Jobicy')).not.toContainText('Full-time');
	await expect(companies).toContainText('Only asked for their open jobs');
	await inspect('jobs-searching');

	await release();
	await expect(line(page)).toHaveText(
		'No complete answer from Jobicy. Jobs from there may be missing. Sources that answered in full: 3 of 4. Jobs found: 3.'
	);
	await expect(line(page)).toHaveClass(/careful/);
	await expect(ba).toBeHidden();
	await line(page).focus();
	await page.keyboard.press('Enter');
	await expect(ba).toContainText('118 received, 1 in your list.');
	await expect(ba).toContainText('Last 14 days');
	await expect(ba).not.toContainText('Limit reached');
	await expect(row(page, 'Himalayas')).toContainText(
		'60 received, 1 in your list. Limit reached, there may be more.'
	);
	await expect(row(page, 'Jobicy')).toContainText('No answer.');
	await expect(companies).toContainText('31 received, 1 in your list.');
	await expect(line(page)).toBeFocused();
	await inspect('jobs-sources');
	await page.keyboard.press('Space');
	await expect(ba).toBeHidden();
	await expect(line(page)).toBeFocused();
});

test('the line describes the search that ran, and closes with the next one', async ({
	page,
	seed,
	answer
}) => {
	await seed({ profile: false, jobCriteria: criteria });
	const received = { arbeitsagentur: { count: 9, more: false } };
	await openJobs(page, answer, { reply: found({ received }) });
	await search(page).click();
	await expect(line(page)).toHaveText('Sources that answered in full: 3 of 3. Jobs found: 3.');
	await expect(line(page)).not.toHaveClass(/careful/);

	await page.getByLabel('Job titles, one per line').fill('Gardener');
	await page.getByRole('checkbox', { name: 'Remote in Germany' }).uncheck();
	await line(page).click();
	const ba = row(page, 'Bundesagentur für Arbeit');
	await expect(ba).toContainText('Frontend Developer · 10115 Berlin, 25 km · All of Germany');
	await expect(row(page, 'Himalayas')).toContainText('1 in your list.');

	await link(page, agencyJob).click();
	await page.getByRole('button', { name: 'Dismiss' }).click();
	await expect(line(page)).toContainText('Jobs found: 2.');
	await expect(ba).toContainText('9 received, 0 in your list.');
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(line(page)).toContainText('Jobs found: 3.');
	await expect(ba).toContainText('9 received, 1 in your list.');

	await openJobs(page, answer);
	await line(page).click();
	await expect(ba).toContainText('Frontend Developer · 10115 Berlin, 25 km · All of Germany');

	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await search(page).click();
	await expect(status(page)).toContainText('Jobs found: 3.');
	await expect(ba).toBeHidden();
	await expect(line(page)).toBeVisible();
});

test('a search that is cancelled or fails leaves the line of the last one', async ({
	page,
	seed,
	answer
}) => {
	await seed({ profile: false, jobCriteria: criteria });
	await openJobs(page, answer);
	await search(page).click();
	const last = 'Sources that answered in full: 3 of 3. Jobs found: 3.';
	await expect(line(page)).toHaveText(last);

	await page.getByRole('checkbox', { name: 'Remote in Germany' }).uncheck();
	const release = await answer('jobs', found({ jobs: [] }), { hold: true });
	await search(page).click();
	await expect(page.getByText('Asking…', { exact: true })).toHaveCount(1);
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.locator('.problem')).toContainText('Cancelled.');
	await expect(page.getByText('Asking…', { exact: true })).toHaveCount(0);
	await expect(line(page)).toHaveText(last);
	await release();
	await expect(line(page)).toHaveText(last);

	await answer('jobs', { ok: false, code: 'jobs-unreachable' });
	await search(page).click();
	await expect(page.locator('.problem')).toContainText('None of the job boards answered.');
	await expect(page.getByText('Asking…', { exact: true })).toHaveCount(0);
	await expect(line(page)).toHaveText(last);
});

test('a second search during the first shows only what the second one asks', async ({
	page,
	seed,
	answer
}) => {
	await seed({ profile: false, jobCriteria: criteria });
	await openJobs(page, answer);
	const first = await answer('jobs', found({ jobs: [] }), { hold: true });
	await search(page).click();
	await expect(row(page, 'Himalayas')).toContainText('Asking…');
	await page.getByRole('checkbox', { name: 'Remote in Germany' }).uncheck();
	const second = await answer('jobs', found(), { hold: true });
	await search(page).click();
	await expect(row(page, 'Himalayas')).toHaveCount(0);
	await expect(row(page, 'Bundesagentur für Arbeit')).toContainText('Asking…');
	await second();
	await expect(line(page)).toHaveText('Sources that answered in full: 1 of 1. Jobs found: 3.');
	await first();
	await expect(line(page)).toHaveText('Sources that answered in full: 1 of 1. Jobs found: 3.');
});

test('a list from before still opens and names its gaps, without a line', async ({
	page,
	seed,
	answer
}) => {
	const followed = { missing: ['DeepL'], leftOut: 4 };
	await seed({ profile: false, jobList: list({ missing: ['jobicy'], followed }) });
	await openJobs(page, answer);
	await expect(link(page, agencyJob)).toBeVisible();
	await expect(line(page)).toHaveCount(0);
	await expect(page.getByText('Jobs found: 3.')).toBeVisible();
	const notice = page.locator('.notice');
	await expect(notice).toContainText('No complete answer from Jobicy.');
	await expect(notice).toContainText('No answer from DeepL.');
});

test('works without a profile, sorted by date', async ({ page, seed, answer }) => {
	await seed({ profile: false, jobCriteria: criteria });
	await openJobs(page, answer);
	await expect(compare(page)).toBeDisabled();
	await expect(compare(page)).not.toBeChecked();
	await expect(page.getByRole('link', { name: 'Create your profile' })).toBeVisible();
	await search(page).click();
	await expect(status(page)).toHaveText('Jobs found: 3.');
	await expect(page.getByRole('list', { name: 'Jobs found' }).getByRole('link')).toHaveText(
		[agencyJob, webJob, sapJob].map(({ title }) => new RegExp(`^\\s*${title.slice(0, 10)}`))
	);
	expect(await tasks(page)).toEqual(['jobs']);
	await expect(page.getByRole('button', { name: /^Compare the next/ })).toHaveCount(0);
});

test('the comparison can be turned off, stays off, and can be asked for later', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer);
	await compare(page).uncheck();
	// Loading the page again at once can be faster than saving.
	await expect.poll(() => storedSetting(page, 'compareJobs')).toBe(false);
	await openJobs(page, answer);
	await expect(compare(page)).not.toBeChecked();
	await search(page).click();
	await expect(status(page)).toHaveText('Jobs found: 3.');
	expect(await tasks(page)).toEqual(['jobs']);
	const next = page.getByRole('button', { name: 'Compare the next 3' });
	await next.focus();
	await page.keyboard.press('Enter');
	await expect(status(page)).toHaveText('Comparison done.');
	await expect(next).toHaveCount(0);
	// The button is gone, so the keyboard continues at the list.
	await expect(page.getByRole('heading', { name: 'Jobs found' })).toBeFocused();
});

test('compares 25 jobs at a time', async ({ page, seed, answer }) => {
	const many = Array.from({ length: 30 }, (_, index) => ({
		...webJob,
		id: `jobicy-${index}`,
		title: `Web Engineer ${index}`
	}));
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer, { reply: found({ jobs: many }) });
	await search(page).click();
	// The stand-in rates three; the others stay where they are and do not hold up the rest.
	await expect(status(page)).toContainText('Some jobs could not be compared.');
	const left = page.getByRole('list', { name: 'Not compared yet' }).getByRole('link');
	await expect(left).toHaveCount(27);
	await page.getByRole('button', { name: 'Compare the next 5' }).click();
	await expect(left).toHaveCount(24);
	const matches = (await sent(page)).filter(({ task }) => task === 'match');
	expect(matches.map(({ body }) => (body as { jobs: unknown[] }).jobs.length)).toEqual([25, 5]);
});

test('leaves out words, and jobs in another language', async ({ page, seed, answer }) => {
	await seed({ jobCriteria: { ...criteria, remoteEurope: true } });
	const later = { ...sapJob, id: 'jobicy-44', title: 'Consultant' };
	await openJobs(page, answer, { reply: found({ jobs: [...jobs, later] }) });
	await page.getByLabel('Leave out, one per line').fill('sap\nKiosk Labs');
	await page.getByLabel('Language of the posting').selectOption('German');
	await search(page).click();
	await expect(link(page, agencyJob)).toBeVisible();
	for (const job of [webJob, sapJob, later]) await expect(link(page, job)).toHaveCount(0);
	await expect(page.getByText('Left out because of their language: 1.')).toBeVisible();
	const [asked] = await sent(page);
	expect(JSON.stringify(asked.body)).not.toContain('Kiosk');
});

test('an open job stays when its text shows that it is in another language', async ({
	page,
	seed,
	answer
}) => {
	await seed({ profile: false, jobCriteria: { ...criteria, language: 'en' } });
	const germanText =
		'Wir suchen dich für unser Team. Du baust mit uns die Oberfläche und bist für das Produkt da.';
	await openJobs(page, answer, {
		reply: found({ jobs: [agencyJob, sapJob] }),
		loaded: { ok: true, data: [{ id: agencyJob.id, text: germanText }] }
	});
	await search(page).click();
	await link(page, agencyJob).click();
	await expect(page.getByText(germanText)).toBeVisible();
	const title = page.getByRole('heading', { level: 1 });
	await expect(title).toHaveText(agencyJob.title);
	await expect(title).toBeFocused();
	const reason = page.getByText('This posting is not in the language you searched for.');
	await expect(reason).toBeVisible();
	await expect(page.getByRole('button', { name: 'Analyse this job' })).toBeEnabled();

	await link(page, sapJob).click();
	await expect(title).toHaveText(sapJob.title);
	await expect(reason).toHaveCount(0);
	await expect(link(page, agencyJob)).toHaveCount(0);
	await expect(page.getByText('Left out because of their language: 1.')).toBeVisible();
});

test('says so when there was nothing to compare', async ({ page, seed, answer }) => {
	await seed({ jobCriteria: { ...criteria, language: 'en' } });
	const germanText =
		'Wir suchen dich für unser Team. Du baust mit uns die Oberfläche und bist für das Produkt da.';
	await openJobs(page, answer, {
		reply: found({ jobs: [agencyJob] }),
		loaded: { ok: true, data: [{ id: agencyJob.id, text: germanText }] }
	});
	await search(page).click();
	await expect(status(page)).toContainText('Nothing was compared');
	expect(await tasks(page)).toEqual(['jobs', 'jobTexts']);
});

test('says when the list is full', async ({ page, seed, answer }) => {
	const many = Array.from({ length: 301 }, (_, index) => ({
		...agencyJob,
		id: `jobicy-${index}`,
		title: `Developer ${index}`
	}));
	await seed({ profile: false, jobCriteria: criteria });
	await openJobs(page, answer, { reply: found({ jobs: many }) });
	await search(page).click();
	await expect(status(page)).toHaveText('Jobs found: 300.');
	await expect(page.getByText('The list holds 300 jobs at most:')).toBeVisible();
});

test('names a board that is missing, and keeps the last list when all are', async ({
	page,
	seed,
	answer
}) => {
	await seed({ profile: false, jobCriteria: criteria });
	await openJobs(page, answer, { reply: found({ missing: ['himalayas'], days: 14 }) });
	await search(page).click();
	const missing = 'No complete answer from Himalayas. Jobs from there may be missing.';
	await expect(status(page)).toHaveText(`Jobs found: 3. ${missing}`);
	await expect(page.locator('.notice', { hasText: missing })).toBeVisible();
	await expect(page.getByText('goes back only 14 days')).toBeVisible();

	await openJobs(page, answer, { reply: { ok: false, code: 'jobs-unreachable' } });
	await search(page).click();
	await expect(page.locator('.problem')).toContainText('None of the job boards answered.');
	await expect(page.locator('.problem')).toBeFocused();
	await expect(link(page, agencyJob)).toBeVisible();
});

test('says when nothing was found and when the place is unknown', async ({
	page,
	seed,
	answer,
	inspect
}) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer, { reply: found({ jobs: [], place: null }) });
	await search(page).click();
	await expect(page.getByText('No jobs found.', { exact: false })).toBeVisible();
	await expect(page.getByText('does not know this place')).toBeVisible();
	expect(await tasks(page)).toEqual(['jobs']);
	await inspect('jobs-none');
});

test('a dismissed job can be brought back, and otherwise stays away', async ({
	page,
	seed,
	answer
}) => {
	await seed({ profile: false, jobCriteria: criteria, jobList: list() });
	await openJobs(page, answer, { path: `#/jobs/${webJob.id}` });
	const title = page.getByRole('heading', { level: 1 });
	const dismiss = page.getByRole('button', { name: 'Dismiss' });
	await dismiss.click();
	await expect(status(page)).toHaveText(`Dismissed: ${webJob.title}`);
	await expect(link(page, webJob)).toHaveCount(0);
	await expect(title).toHaveText(sapJob.title);
	await expect(title).toBeFocused();
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(title).toHaveText(webJob.title);
	await expect(title).toBeFocused();
	await expect(link(page, webJob)).toBeVisible();

	await dismiss.click();
	await expect(title).toHaveText(sapJob.title);
	await openJobs(page, answer);
	await search(page).click();
	await expect(status(page)).toHaveText('Jobs found: 2.');
	await expect(link(page, webJob)).toHaveCount(0);

	for (const next of [sapJob.title, 'Find jobs']) {
		await (next === 'Find jobs' ? link(page, sapJob) : link(page, agencyJob)).click();
		await dismiss.click();
		await expect(title).toHaveText(next);
		await expect(title).toBeFocused();
	}
	await expect(page.getByText('Nothing left in this list.')).toBeVisible();
});

test('a backup brings the choices and the dismissed jobs to an empty browser', async ({
	page,
	seed,
	answer,
	otherPage: other
}) => {
	await seed({ jobCriteria: criteria, jobList: list() });
	await openJobs(page, answer, { path: `#/jobs/${webJob.id}` });
	await compare(page).uncheck();
	await page.getByRole('button', { name: 'Dismiss' }).click();
	await expect(status(page)).toHaveText(`Dismissed: ${webJob.title}`);
	await page.goto('#/settings');
	const waiting = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download backup' }).click();
	const file = await (await waiting).path();

	await other.goto('#/setup');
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
	await expect(other.getByLabel('Job titles, one per line')).toHaveValue(
		criteria.titles.join('\n')
	);
	await expect(compare(other)).not.toBeChecked();
	await search(other).click();
	await expect(status(other)).toHaveText('Jobs found: 2.');
	await expect(link(other, webJob)).toHaveCount(0);
});

test('the last list is still there, and the next search marks what is new', async ({
	page,
	seed,
	answer
}) => {
	const rating = { fit: 'good', reason: 'Rated before.' } as const;
	const [first, second] = list().jobs;
	await seed({
		jobCriteria: criteria,
		jobList: list({
			jobs: [{ ...first, rating }, second],
			comparedWith: '2026-12-01T10:00:00.000Z'
		})
	});
	await openJobs(page, answer);
	await expect(link(page, agencyJob)).toContainText('Rated before.');
	await search(page).click();
	await expect(status(page)).toHaveText('Comparison done.');
	await expect(link(page, sapJob)).toContainText('New ·');
	await expect(link(page, webJob)).not.toContainText('New ·');
	// A job that has a rating and a text is not asked for again.
	await expect(link(page, agencyJob)).toContainText('Rated before.');
	expect(await tasks(page)).toEqual(['jobs', 'match']);
});

test('ratings from before the profile changed can be renewed', async ({ page, seed, answer }) => {
	const rating = { fit: 'poor', reason: 'Rated before.' } as const;
	await seed({
		jobList: list({
			jobs: list().jobs.map((job) => ({ ...job, rating })),
			comparedWith: '2026-11-01T10:00:00.000Z'
		})
	});
	await openJobs(page, answer);
	await expect(page.getByText('Your profile has changed since this comparison.')).toBeVisible();
	await page.getByRole('button', { name: 'Compare again' }).click();
	await expect(status(page)).toHaveText('Comparison done.');
	await expect(page.getByText('Rated before.')).toHaveCount(0);
	await expect(page.getByText('Your profile has changed')).toHaveCount(0);
});

test('a comparison that fails or is cancelled leaves the list usable', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria });
	const says = (mode: string) => ({
		reply: found({ jobs: [{ ...webJob, text: `[[fake:${mode}]]` }] })
	});
	await openJobs(page, answer, says('rate-limited'));
	await search(page).click();
	await expect(page.locator('.problem')).toContainText('usage limit');
	await expect(link(page, webJob)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Compare the next 1' })).toBeVisible();

	await seed({ jobCriteria: criteria, jobList: list({ jobs: [] }) });
	await openJobs(page, answer, says('hang'));
	await search(page).click();
	await expect(status(page)).toContainText('Comparing with your profile…');
	await expect(link(page, webJob)).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.locator('.problem')).toContainText('Cancelled.');
	await expect(page.locator('.problem')).toBeFocused();
});

for (const how of ['Cancel', 'Applications'] as const) {
	test(`${how} during the search starts no comparison`, async ({ page, seed, answer }) => {
		await seed({ jobCriteria: criteria, records: [record] });
		await openJobs(page, answer);
		const release = await answer('jobs', found(), { hold: true });
		await search(page).click();
		await expect(status(page)).toHaveText('Asking the job boards…');
		await expect(search(page)).toBeFocused();
		await page.getByRole(how === 'Cancel' ? 'button' : 'link', { name: how }).click();
		if (how === 'Cancel') await expect(page.locator('.problem')).toContainText('Cancelled.');
		else await expect(page).toHaveURL(/#\/records/);
		await release();
		expect(await tasks(page)).not.toContain('match');
	});
}

test('a posting whose text cannot be loaded says so', async ({ page, seed, answer }) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer, { loaded: { ok: true, data: [] } });
	await search(page).click();
	await expect(status(page)).toContainText('Some jobs could not be compared.');
	await link(page, agencyJob).click();
	await expect(page.getByText('could not be loaded')).toBeVisible();
	const analyse = page.getByRole('button', { name: 'Analyse this job' });
	await expect(analyse).toBeDisabled();
	await expect(analyse).toHaveAccessibleDescription('This needs the text of the posting.');

	const again = page.getByRole('button', { name: 'Try again' });
	await answer('jobTexts', { ok: false, code: 'failed' });
	await again.click();
	await expect(page.locator('.problem')).toBeFocused();

	await answer('jobTexts', { ok: true, data: [] });
	await again.focus();
	await page.keyboard.press('Enter');
	await expect(status(page)).toContainText('could not be loaded');
	await expect(page.locator('.problem')).toHaveCount(0);

	const release = await answer('jobTexts', { ok: true, data: texts }, { hold: true });
	await again.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByText('Loading the posting…')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Posting', exact: true })).toBeFocused();
	await release();
	await expect(status(page)).toHaveText('Posting loaded.');
	await expect(page.getByText(text)).toBeVisible();
	await expect(analyse).toBeEnabled();
});

test('an unfinished posting is only replaced after asking', async ({ page, seed, answer }) => {
	await seed({ jobList: list(), draft: { url: '', text: 'Half a posting', running: false } });
	await openJobs(page, answer, { path: `#/jobs/${webJob.id}` });
	const analyse = page.getByRole('button', { name: 'Analyse this job' });
	const dialog = page.getByRole('dialog', { name: 'Replace the unfinished posting?' });
	await analyse.click();
	await expect(dialog.getByRole('button', { name: 'Keep it' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(analyse).toBeFocused();
	await page.getByRole('link', { name: 'New posting' }).click();
	await expect(page.getByLabel('Posting text')).toHaveValue('Half a posting');
	await page.goBack();
	await analyse.click();
	await dialog.getByRole('button', { name: 'Replace it' }).click();
	await expect(page.getByLabel('Posting text')).toHaveValue(new RegExp(webJob.company));
});

test('knows a job that is already an application, and one that is gone', async ({
	page,
	seed,
	answer
}) => {
	await seed({
		jobList: list(),
		records: [{ ...record, url: `${webJob.url}?utm_source=api#apply` }]
	});
	await openJobs(page, answer, { path: `#/jobs/${webJob.id}` });
	await expect(link(page, webJob)).toContainText('Analysed');
	await expect(link(page, agencyJob)).not.toContainText('Analysed');
	await expect(link(page, sapJob)).not.toContainText('Analysed');
	await expect(page.getByText('You analysed this job on Dec 1, 2026.')).toBeVisible();
	await link(page, sapJob).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(sapJob.title);
	await expect(page.getByText('You analysed this job')).toHaveCount(0);
	await openJobs(page, answer, { path: '#/jobs/jobicy-404' });
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('This job is not in the list');
});

test('marks analysed and applied jobs in the list and keeps their ratings', async ({
	page,
	seed,
	answer,
	inspect
}) => {
	const [first, second, third] = list().jobs;
	await seed({
		jobCriteria: criteria,
		jobList: list({
			jobs: [
				{ ...first, rating: { fit: 'good', reason: 'Strong React match.' } },
				{ ...second, rating: { fit: 'possible', reason: 'Good TypeScript fit.' } },
				{ ...third, rating: { fit: 'poor', reason: 'Different stack.' } }
			],
			comparedWith: '2026-12-01T10:00:00.000Z'
		}),
		records: [
			{ ...record, url: `${agencyJob.url}?utm_source=newsletter` },
			{
				...record,
				id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
				status: 'applied',
				appliedAt: '2026-12-03',
				url: `${webJob.url}#apply`
			}
		]
	});
	await openJobs(page, answer, { path: `#/jobs/${webJob.id}` });
	await expect(link(page, agencyJob)).toContainText('Analysed');
	await expect(link(page, agencyJob)).toContainText('Strong React match.');
	await expect(link(page, webJob)).toContainText('Applied Dec 3, 2026');
	await expect(link(page, webJob)).toContainText('Good TypeScript fit.');
	await expect(link(page, sapJob)).not.toContainText(/Analysed|Applied/);
	await expect(link(page, sapJob)).toContainText('Different stack.');
	await inspect('jobs-known');
});

test('removes the mark after the application is deleted', async ({ page, seed, answer }) => {
	await seed({ jobList: list(), records: [{ ...record, url: webJob.url }] });
	await openJobs(page, answer, { path: `#/jobs/${webJob.id}` });
	await expect(link(page, webJob)).toContainText('Analysed');
	await page.getByRole('link', { name: 'Open that application' }).click();
	await expect(page).toHaveURL(`#/records/${record.id}`);
	await page.getByRole('button', { name: 'Delete application' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete application' }).click();
	await expect(page.getByRole('status')).toHaveText('Application deleted.');
	await page
		.getByRole('navigation', { name: 'Main' })
		.getByRole('link', { name: 'Find jobs' })
		.click();
	await expect(link(page, webJob)).not.toContainText('Analysed');
});

for (const event of ['focus', 'visibilitychange'] as const) {
	test(`drops the mark on ${event} after deletion in another tab`, async ({
		page,
		context,
		seed,
		answer
	}) => {
		await seed({ jobList: list(), records: [{ ...record, url: webJob.url }] });
		await openJobs(page, answer, { path: `#/jobs/${webJob.id}` });
		await expect(link(page, webJob)).toContainText('Analysed');
		await expect(page.getByText('You analysed this job on Dec 1, 2026.')).toBeVisible();

		const tab = await context.newPage();
		await tab.goto(`${APP}#/records/${record.id}`);
		await tab.getByRole('button', { name: 'Delete application' }).click();
		await tab.getByRole('dialog').getByRole('button', { name: 'Delete application' }).click();
		await expect(tab.getByRole('status')).toHaveText('Application deleted.');

		await page.evaluate((kind) => {
			if (kind === 'focus') window.dispatchEvent(new Event('focus'));
			else document.dispatchEvent(new Event('visibilitychange'));
		}, event);
		await expect(link(page, webJob)).not.toContainText('Analysed');
		await expect(page.getByText('You analysed this job')).toHaveCount(0);
		await tab.close();
	});
}

test('leaves known jobs out of the comparison and does not count them', async ({
	page,
	seed,
	answer
}) => {
	await seed({
		jobCriteria: criteria,
		records: [{ ...record, url: `${webJob.url}?utm_source=api` }]
	});
	await openJobs(page, answer);
	await search(page).click();
	await expect(status(page)).toHaveText('Comparison done.');
	const match = (await sent(page)).find(({ task }) => task === 'match');
	expect(match).toBeDefined();
	expect(JSON.stringify(match?.body)).not.toContain(webJob.title);
	expect(JSON.stringify(match?.body)).toContain(agencyJob.title);
	const uncompared = page.getByRole('list', { name: 'Not compared yet' }).getByRole('link');
	await expect(uncompared).toHaveCount(1);
	await expect(uncompared).toContainText(webJob.title);
	await expect(uncompared).toContainText('Analysed');
	await expect(page.getByRole('button', { name: /^Compare the next/ })).toHaveCount(0);
});

test('compares nothing when Compare again meets only known jobs', async ({
	page,
	seed,
	answer
}) => {
	const knownJob = { ...list().jobs[1], rating: { fit: 'poor' as const, reason: 'Rated before.' } };
	await seed({
		jobList: list({ jobs: [knownJob], comparedWith: '2026-11-01T10:00:00.000Z' }),
		records: [{ ...record, url: webJob.url }]
	});
	await openJobs(page, answer);
	await page.getByRole('button', { name: 'Compare again' }).click();
	await expect(status(page)).toContainText('Nothing was compared');
	expect(await tasks(page)).toEqual([]);
	await expect(link(page, webJob)).toContainText('Analysed');
	await expect(link(page, webJob)).not.toContainText('Rated before.');
});

/** An application for what is probably the first job, under another link. */
const similar = {
	...record,
	url: 'https://company.example/careers/frontend',
	analysis: {
		...record.analysis,
		company: { ...record.analysis.company, name: 'Nordlicht Software' },
		role: { ...record.analysis.role, title: 'Frontend  developer' }
	}
};

test('marks a possible match by title and company, links to it, and keeps comparing it', async ({
	page,
	seed,
	answer,
	inspect
}) => {
	await seed({ jobList: list(), records: [similar] });
	await openJobs(page, answer);
	await expect(link(page, agencyJob)).toContainText('You may know this job');
	await expect(link(page, agencyJob)).not.toContainText(/Analysed|Applied/);
	await expect(link(page, webJob)).not.toContainText('You may know this job');
	await expect(link(page, sapJob)).not.toContainText('You may know this job');

	await link(page, agencyJob).click();
	await expect(
		page.getByText('This may be the same job as one you analysed on Dec 1, 2026.')
	).toBeVisible();
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await inspect('jobs-maybe-known');

	await page.keyboard.press('Tab');
	await expect(page.getByRole('link', { name: 'Open that application' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Analyse this job' })).toBeFocused();

	await page.getByRole('link', { name: 'Open that application' }).click();
	await expect(page).toHaveURL(`#/records/${similar.id}`);
});

test('keeps possible-match wording unsure when applied, and prefers an identical link', async ({
	page,
	seed,
	answer
}) => {
	const appliedSimilar = {
		...similar,
		id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
		status: 'applied' as const,
		appliedAt: '2026-12-03'
	};
	await seed({ jobList: list(), records: [appliedSimilar] });
	await openJobs(page, answer, { path: `#/jobs/${agencyJob.id}` });
	await expect(link(page, agencyJob)).toContainText('You may know this job');
	await expect(link(page, agencyJob)).not.toContainText('Applied');
	await expect(
		page.getByText('This may be the same job as one you applied for on Dec 3, 2026.')
	).toBeVisible();

	const exactLink = { ...record, url: agencyJob.url };
	await seed({ jobList: list(), records: [exactLink, appliedSimilar] });
	await openJobs(page, answer, { path: `#/jobs/${agencyJob.id}` });
	await expect(link(page, agencyJob)).toContainText('Analysed');
	await expect(link(page, agencyJob)).not.toContainText('You may know this job');
	await expect(page.getByText('You analysed this job on Dec 1, 2026.')).toBeVisible();
	await expect(page.getByText('This may be the same job')).toHaveCount(0);
});

test('still compares a possible match and counts it in Compare the next', async ({
	page,
	seed,
	answer
}) => {
	await seed({ jobCriteria: criteria, records: [similar] });
	await openJobs(page, answer);
	await compare(page).uncheck();
	await search(page).click();
	await expect(status(page)).toHaveText('Jobs found: 3.');
	const next = page.getByRole('button', { name: 'Compare the next 3' });
	await expect(next).toBeVisible();
	await next.click();
	await expect(status(page)).toHaveText('Comparison done.');
	const match = (await sent(page)).find(({ task }) => task === 'match');
	expect(match).toBeDefined();
	expect(JSON.stringify(match?.body)).toContain(agencyJob.title);
});

test('text from a job board is shown as text, never as markup', async ({ page, seed, answer }) => {
	const hostile = '<img src=x onerror="document.title=\'hacked\'"><script>steal()</script>';
	const job = { ...webJob, title: hostile, company: hostile, text: hostile, isNew: false };
	await seed({ jobList: list({ jobs: [job] }) });
	await openJobs(page, answer, { path: `#/jobs/${job.id}` });
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(hostile);
	await expect(page.locator('main img, main script')).toHaveCount(0);
	expect(await page.title()).not.toBe('hacked');
});

test('works with the keyboard alone', async ({ page, seed, answer }) => {
	await seed({ jobCriteria: criteria });
	await openJobs(page, answer);
	await page.getByLabel('City or postcode').focus();
	await page.keyboard.press('Enter');
	await expect(status(page)).toHaveText('Comparison done.');
	await search(page).focus();
	await page.keyboard.press('Tab');
	await expect(page.getByText('Companies you follow (0)')).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(line(page)).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(link(page, agencyJob)).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Analyse this job' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('#/');
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('long names fit a phone screen, in the line and in its rows', async ({
	page,
	seed,
	answer
}) => {
	await page.setViewportSize({ width: 360, height: 740 });
	const name = 'Donaudampfschifffahrtsgesellschaft'.repeat(2);
	const companies = [company, { ...company, slug: 'long', name }];
	await seed({ profile: false, jobCriteria: { ...criteria, place: name }, companies });
	await openJobs(page, answer, { reply: found({ followed: { missing: [name], received: 1 } }) });
	await search(page).click();
	await line(page).click();
	await expect(row(page, '2 companies you follow')).toContainText('Only part of the answer');
	const [overflow, scrolls] = await page.evaluate(() => [
		document.documentElement.scrollWidth - document.documentElement.clientWidth,
		[...document.querySelectorAll('main details ul')].some(
			(list) => list.scrollHeight > list.clientHeight + 1
		)
	]);
	expect(overflow).toBeLessThanOrEqual(0);
	expect(scrolls).toBe(false);
});

test('fits a phone screen', async ({ page, seed, answer, inspect }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await seed({ jobCriteria: criteria, jobList: list({ missing: ['jobicy'] }) });
	await openJobs(page, answer, { path: `#/jobs/${webJob.id}` });
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
	await inspect('jobs-phone');
});
