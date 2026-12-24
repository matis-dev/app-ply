import { expect, record, test } from './fixtures';

const other = {
	...record,
	id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
	createdAt: '2026-12-05T10:00:00.000Z',
	url: undefined,
	analysis: { ...record.analysis, company: { name: 'Hafen Labs', summary: 'A small studio.' } }
};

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
