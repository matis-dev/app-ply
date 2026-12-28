import { analysis } from '../tests/samples';
import { expect, record, test } from './fixtures';

const other = {
	...record,
	id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
	createdAt: '2026-12-05T10:00:00.000Z',
	url: undefined,
	analysis: { ...record.analysis, company: { name: 'Hafen Labs', summary: 'A small studio.' } }
};

const factLabels = ['Salary', 'Closing date', 'Contact', 'Reference number'];
const closing = (closes: string) => ({
	...record,
	analysis: { ...analysis, asksFor: undefined, postingFacts: { ...analysis.postingFacts!, closes } }
});

test('empty list points to the first analysis', async ({ page, seed, inspect }) => {
	await seed();
	await page.goto('#/records');
	await inspect('records-empty');
	await page.getByRole('link', { name: 'Analyse a posting' }).click();
	await expect(page).toHaveURL('#/');
});

test('opens the newest application first, and deletes with the keyboard', async ({
	page,
	seed,
	inspect
}) => {
	await seed({ records: [record, other] });
	await page.goto('#/records');
	await expect(page).toHaveURL(`#/records/${other.id}`);
	const list = page.getByRole('navigation', { name: 'Applications' });
	await expect(list.getByRole('listitem').first()).toContainText('Hafen Labs');
	await expect(list.getByRole('link', { name: 'Hafen Labs' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await inspect('records-list');

	await page.getByRole('link', { name: 'Nordlicht' }).focus();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(`#/records/${record.id}`);
	await expect(page).toHaveTitle('Nordlicht Software GmbH · app-ply');
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await inspect('records-detail');

	const trigger = page.getByRole('button', { name: 'Delete application' });
	await trigger.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: 'Keep application' })).toBeFocused();
	await inspect('records-delete');
	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();

	await page.keyboard.press('Enter');
	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(`#/records/${other.id}`);
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await expect(page.getByRole('status')).toHaveText('Application deleted.');
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toHaveCount(0);
});

test('says when nothing was found, and when nobody looked', async ({ page, seed }) => {
	await seed({
		records: [
			{ ...record, research: { findings: [] } },
			{ ...other, research: undefined }
		]
	});
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByText('The web search found nothing certain')).toBeVisible();
	await page.goto(`#/records/${other.id}`);
	await expect(page.getByText('The company was not looked up on the web.')).toBeVisible();
});

test('an unknown application says so', async ({ page, seed }) => {
	await seed({ records: [record] });
	await page.goto('#/records/nope');
	await expect(page.getByText('Application not found')).toBeVisible();
});

test('the skip link comes first and the nav follows in order', async ({ page, seed }) => {
	await seed({ records: [record] });
	await page.goto('#/records');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	for (const name of [
		'Skip to content',
		'Find jobs',
		'New posting',
		'Applications',
		'Profile and CV',
		'Settings'
	]) {
		await page.keyboard.press('Tab');
		await expect(page.getByRole('link', { name, exact: true })).toBeFocused();
	}
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: /^(Dark|Light) theme$/ })).toBeFocused();
});

for (const { closes, entry, shown, passed } of [
	{ closes: '2027-01-15', entry: 'Closes Jan 15, 2027', shown: 'Jan 15, 2027', passed: false },
	{ closes: '2026-12-21', entry: 'Closes Dec 21, 2026', shown: 'Dec 21, 2026', passed: false },
	{
		closes: '2026-12-20',
		entry: 'Closing date passed: Dec 20, 2026',
		shown: 'Dec 20, 2026',
		passed: true
	},
	{ closes: 'as soon as possible', entry: '', shown: 'as soon as possible', passed: false }
]) {
	test(`shows the closing date "${closes}" in words`, async ({ page, seed, inspect }) => {
		await page.clock.setFixedTime('2026-12-21T09:00:00Z');
		await seed({ records: [closing(closes), other] });
		await page.goto(`#/records/${record.id}`);
		for (const label of factLabels)
			await expect(page.getByRole('term').getByText(label, { exact: true })).toBeVisible();
		await expect(page.getByRole('definition').getByText(shown, { exact: true })).toBeVisible();
		await expect(page.getByText('This date has passed.')).toHaveCount(passed ? 1 : 0);
		const item = page.getByRole('link', { name: 'Nordlicht' });
		await expect(item).toContainText('Analysed Dec 1, 2026');
		if (entry) await expect(item).toContainText(entry);
		else await expect(item).not.toContainText(/clos|possible/i);
		if (passed) await inspect('records-facts');
	});
}

test('an application that was sent keeps its closing date out of the list', async ({
	page,
	seed
}) => {
	await page.clock.setFixedTime('2026-12-21T09:00:00Z');
	await seed({ records: [closing('2027-01-15')] });
	await page.goto(`#/records/${record.id}`);
	const item = page.getByRole('link', { name: 'Nordlicht' });
	await expect(item).toContainText('Closes Jan 15, 2027');
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(item).toContainText('Applied Dec 21, 2026');
	await expect(item).not.toContainText('Closes');
	await expect(page.getByRole('definition').getByText('Jan 15, 2027')).toBeVisible();
});

test('shows no line for a fact that the posting does not state', async ({ page, seed }) => {
	const nothing = { salary: '', closes: '', contact: '', reference: '' };
	const silent = { ...other, analysis: { ...analysis, postingFacts: nothing } };
	await seed({ records: [record, silent] });
	for (const { id } of [record, silent]) {
		await page.goto(`#/records/${id}`);
		await expect(page.getByRole('term').getByText('Location')).toBeVisible();
		for (const label of factLabels)
			await expect(page.getByRole('term').getByText(label, { exact: true })).toHaveCount(0);
	}
	await expect(page.getByRole('navigation', { name: 'Applications' })).not.toContainText('Clos');
});

test('shows what the posting asks for, and hides the heading when there is nothing', async ({
	page,
	seed
}) => {
	const asked = { ...record, analysis };
	const empty = { ...other, analysis: { ...analysis, asksFor: [] } };
	const blank = {
		...other,
		id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0003',
		analysis: { ...analysis, asksFor: ['Not stated', ' '] }
	};
	const legacy = { ...record, id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0004' };
	await seed({ records: [asked, empty, blank, legacy] });

	await page.goto(`#/records/${asked.id}`);
	await expect(page.getByRole('heading', { name: 'The posting asks for' })).toBeVisible();
	for (const item of analysis.asksFor!)
		await expect(
			page.locator('aside').getByRole('listitem').getByText(item, { exact: true })
		).toBeVisible();

	for (const { id } of [empty, blank, legacy]) {
		await page.goto(`#/records/${id}`);
		await expect(page.getByRole('heading', { name: 'At a glance' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'The posting asks for' })).toHaveCount(0);
	}
});

test('long facts fit a phone screen', async ({ page, seed }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	const long = 'x'.repeat(300);
	const postingFacts = { salary: long, closes: long, contact: long, reference: long };
	await seed({
		records: [{ ...record, analysis: { ...analysis, postingFacts, asksFor: [long] } }]
	});
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByRole('definition').getByText(long)).toHaveCount(4);
	await expect(page.locator('aside').getByRole('listitem').getByText(long)).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('fits a phone screen without sideways scrolling', async ({ page, seed, inspect }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await seed({ records: [record] });
	for (const path of ['#/', '#/jobs', '#/profile', '#/settings', `#/records/${record.id}`]) {
		await page.goto(path);
		await page.getByRole('heading', { level: 1 }).waitFor();
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, path).toBeLessThanOrEqual(0);
	}
	await inspect('records-detail-phone');
});

test('marks a record as applied, shows the day, and takes it back', async ({ page, seed }) => {
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);
	await page.getByLabel('Applied on').fill('2026-12-05');
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(page.getByRole('heading', { name: 'Next step' })).toBeFocused();
	await expect(page.getByRole('status')).toHaveText('Marked as applied.');
	await page.reload();
	await expect(page.getByText('You applied on Dec 5, 2026.')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toContainText('Applied Dec 5, 2026');
	await page.getByRole('button', { name: 'I have not applied yet' }).click();
	await expect(page.getByRole('status')).toHaveText('No longer marked as applied.');
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toContainText('Analysed Dec 1, 2026');
});

test('analysis sections collapse and expand with pointer and keyboard', async ({ page, seed }) => {
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);

	const fitToggle = page.getByRole('button', { name: 'Where you fit' });
	const firstPoint = page.getByText(record.analysis.fit.strengths[0].point);
	await expect(fitToggle).toHaveAttribute('aria-expanded', 'true');
	await expect(firstPoint).toBeVisible();

	await fitToggle.click();
	await expect(fitToggle).toHaveAttribute('aria-expanded', 'false');
	await expect(firstPoint).toBeHidden();

	await fitToggle.focus();
	await page.keyboard.press('Enter');
	await expect(fitToggle).toHaveAttribute('aria-expanded', 'true');
	await expect(firstPoint).toBeVisible();

	const snapshotToggle = page.getByRole('button', { name: 'Saved posting text' });
	await expect(snapshotToggle).toHaveAttribute('aria-expanded', 'false');
	await expect(page.getByText(record.postingText)).toBeHidden();

	await snapshotToggle.click();
	await expect(snapshotToggle).toHaveAttribute('aria-expanded', 'true');
	await expect(page.getByText(record.postingText)).toBeVisible();
});

test('notes when another application may be for the same job, and drops the notice after deletion', async ({
	page,
	seed,
	inspect
}) => {
	await page.clock.setFixedTime('2026-12-21T09:00:00Z');
	const sameApplied = {
		...record,
		id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
		createdAt: '2026-12-05T10:00:00.000Z',
		status: 'applied' as const,
		appliedAt: '2026-12-10',
		url: 'https://other-board.example/frontend',
		analysis: {
			...record.analysis,
			company: { ...record.analysis.company, name: 'Nordlicht Software SE' },
			role: { ...record.analysis.role, title: 'Senior  frontend engineer' }
		}
	};
	await seed({ records: [record, sameApplied] });
	await page.goto(`#/records/${record.id}`);
	await expect(
		page.getByText('This may be the same job as one you applied for on Dec 10, 2026.')
	).toBeVisible();
	await inspect('records-same-job');

	await page.getByRole('heading', { level: 1 }).focus();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('link', { name: 'Open that application' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Analyse again' })).toBeFocused();

	await page.getByRole('link', { name: 'Open that application' }).click();
	await expect(page).toHaveURL(`#/records/${sameApplied.id}`);
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await expect(
		page.getByText('This may be the same job as one you analysed on Dec 1, 2026.')
	).toBeVisible();

	await page.getByRole('button', { name: 'Delete application' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete application' }).click();
	await expect(page).toHaveURL(`#/records/${record.id}`);
	await expect(page.getByText('This may be the same job')).toHaveCount(0);
});

test('shows no same-job notice for applications with different companies or different titles', async ({
	page,
	seed
}) => {
	const otherRole = {
		...record,
		id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0003',
		createdAt: '2026-12-06T10:00:00.000Z',
		analysis: {
			...record.analysis,
			role: { ...record.analysis.role, title: 'Backend Engineer' }
		}
	};
	await seed({ records: [record, other, otherRole] });
	for (const { id } of [record, other, otherRole]) {
		await page.goto(`#/records/${id}`);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(page.getByText('This may be the same job')).toHaveCount(0);
	}
});
