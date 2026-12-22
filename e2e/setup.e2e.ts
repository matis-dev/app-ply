import { expect, test } from './fixtures';

test('first visit: connects, picks a model, and lands on the profile', async ({
	page,
	inspect
}) => {
	await page.goto('/records');
	await expect(page).toHaveURL('/setup');
	await expect(page.getByRole('navigation')).toHaveCount(0);
	await inspect('setup-provider');

	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.getByRole('heading', { name: 'Step 2 of 3: Connection' })).toBeFocused();
	await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
	await page.getByRole('button', { name: 'Check connection' }).click();
	await expect(page.getByRole('status')).toHaveText('Claude Code is connected.');
	await page.getByRole('button', { name: 'Next' }).click();

	await expect(page.getByRole('heading', { name: 'Step 3 of 3: Model and effort' })).toBeFocused();
	await page.getByLabel('Model').selectOption('opus');
	await page.getByLabel('Effort').selectOption('high');
	await inspect('setup-model');
	await page.getByRole('button', { name: 'Finish setup' }).click();

	await expect(page).toHaveURL('/profile');
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await page.getByRole('link', { name: 'Settings' }).click();
	await expect(page.getByLabel('Model')).toHaveValue('opus');
	await expect(page.getByLabel('Effort')).toHaveValue('high');
});

test('a missing or logged-out tool explains the fix and can be checked again', async ({
	page,
	inspect
}) => {
	let code: string | undefined = 'not-installed';
	await page.route('**/api/provider/check', (route) =>
		code ? route.fulfill({ status: 502, json: { ok: false, code } }) : route.continue()
	);
	await page.goto('/setup');
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('button', { name: 'Check connection' }).click();
	await expect(page.locator('.problem')).toContainText('Claude Code was not found');
	await expect(page.locator('.problem')).toBeFocused();
	await inspect('setup-not-installed');

	code = 'not-logged-in';
	await page.getByRole('button', { name: 'Check again' }).click();
	await expect(page.locator('.problem')).toContainText('claude auth login');
	code = undefined;
	await page.getByRole('button', { name: 'Check again' }).click();
	await expect(page.getByRole('button', { name: 'Next' })).toBeEnabled();
});

test('settings: a change is saved and the theme choice survives a reload', async ({
	page,
	seed,
	inspect
}, { project }) => {
	await seed();
	await page.goto('/settings');
	await inspect('settings');
	await page.getByLabel('Effort').selectOption('low');
	await page.getByRole('button', { name: 'Save settings' }).click();
	await expect(page.getByRole('status')).toHaveText('Settings saved.');

	const theme = page.getByRole('button', { name: 'Dark theme' });
	const startsDark = project.name === 'dark';
	await expect(theme).toHaveAttribute('aria-pressed', String(startsDark));
	await theme.click();
	await page.reload();
	await expect(theme).toHaveAttribute('aria-pressed', String(!startsDark));
	await expect(page.locator('html')).toHaveAttribute('data-theme', startsDark ? 'light' : 'dark');
	await expect(page.getByLabel('Effort')).toHaveValue('low');
});

test('says so when the browser blocks storage', async ({ page }) => {
	await page.addInitScript(() => {
		indexedDB.open = () => {
			throw new DOMException('denied', 'SecurityError');
		};
	});
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'Storage unavailable' })).toBeVisible();
});
