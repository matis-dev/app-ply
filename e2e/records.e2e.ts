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

test('lists, opens, and deletes records with the keyboard', async ({ page, seed, inspect }) => {
	await seed({ records: [record, other] });
	await page.goto('#/records');
	await expect(page.getByRole('main').getByRole('listitem').first()).toContainText('Hafen Labs');
	await inspect('records-list');

	await page.getByRole('link', { name: 'Nordlicht' }).focus();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(`#/records/${record.id}`);
	await expect(page).toHaveTitle('Nordlicht Software GmbH · apply');
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await inspect('records-detail');

	const trigger = page.getByRole('button', { name: 'Delete record' });
	await trigger.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: 'Keep record' })).toBeFocused();
	await inspect('records-delete');
	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();

	await page.keyboard.press('Enter');
	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('#/records');
	await expect(page.getByRole('status')).toHaveText('Record deleted.');
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toHaveCount(0);
});

test('an unknown record says so', async ({ page, seed }) => {
	await seed({ records: [record] });
	await page.goto('#/records/nope');
	await expect(page.getByText('Record not found')).toBeVisible();
});

test('the skip link comes first and the nav follows in order', async ({ page, seed }) => {
	await seed({ records: [record] });
	await page.goto('#/records');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	for (const name of ['Skip to content', 'Analyse', 'Records', 'Profile', 'Settings']) {
		await page.keyboard.press('Tab');
		await expect(page.getByRole('link', { name, exact: true })).toBeFocused();
	}
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Dark theme' })).toBeFocused();
});

test('fits a phone screen without sideways scrolling', async ({ page, seed, inspect }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await seed({ records: [record] });
	for (const path of ['#/', '#/profile', '#/settings', `#/records/${record.id}`]) {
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
	await expect(page.getByRole('status')).toHaveText('Marked as applied.');
	await page.reload();
	await expect(page.getByText('You applied on Dec 5, 2026.')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toContainText('Applied Dec 5, 2026');
	await page.getByRole('button', { name: 'I have not applied yet' }).click();
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toContainText('Considering');
});
