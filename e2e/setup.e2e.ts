import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('first visit: connects, picks a model, and lands on the profile', async ({
	page,
	inspect
}) => {
	await page.goto('#/records');
	await expect(page).toHaveURL('#/setup');
	await expect(page.getByRole('navigation')).toHaveCount(0);
	const step1 = page.getByRole('heading', { name: 'Step 1 of 2: AI provider' });
	const claude = page.getByRole('radio', { name: 'Claude Code' });
	const gemini = page.getByRole('radio', { name: 'Gemini (Antigravity)' });
	const next = page.getByRole('button', { name: 'Next' });
	await expect(step1).toBeVisible();
	await expect(claude).not.toBeChecked();
	await expect(gemini).not.toBeChecked();
	await expect(page.getByRole('button', { name: 'Check connection' })).toHaveCount(0);
	await expect(next).toBeDisabled();
	await expect(next).toHaveAccessibleDescription('Choose an AI provider first.');
	await inspect('setup-provider');

	await claude.focus();
	await page.keyboard.press('Space');
	await expect(claude).toBeChecked();
	await expect(claude).toBeFocused();
	await expect(
		page.getByText('Check that Claude Code is installed and logged in on this computer.')
	).toBeVisible();
	await expect(next).toBeDisabled();
	await expect(next).toHaveAccessibleDescription('Check the connection first.');

	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Check connection' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('status')).toHaveText('Claude Code is connected.');
	await expect(step1).not.toBeFocused();
	await inspect('setup-connected');

	await page.keyboard.press('Tab');
	await expect(next).toBeFocused();
	await expect(next).toBeEnabled();
	await expect(next).toHaveAccessibleDescription('');
	await page.keyboard.press('Enter');

	const step2 = page.getByRole('heading', { name: 'Step 2 of 2: Model and effort' });
	await expect(step2).toBeFocused();
	await page.getByRole('button', { name: 'Back' }).click();
	await expect(step1).toBeFocused();
	await expect(claude).toBeChecked();
	await expect(page.locator('.connected')).toHaveText('Claude Code is connected.');
	await expect(next).toBeEnabled();
	await next.click();

	await expect(step2).toBeFocused();
	await page.getByLabel('Model').selectOption('opus');
	await page.getByLabel('Effort').selectOption('high');
	await inspect('setup-model');
	await page.getByRole('button', { name: 'Finish setup' }).click();

	await expect(page).toHaveURL('#/profile/text');
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await page.getByRole('link', { name: 'Settings' }).click();
	await expect(page.getByLabel('Model')).toHaveValue('opus');
	await expect(page.getByLabel('Effort')).toHaveValue('high');
});

test('with a profile already there, setup ends on Find jobs', async ({ page, seed }) => {
	await seed({ settings: false });
	await page.goto('#/setup');
	await page.getByRole('radio', { name: 'Claude Code' }).check();
	await page.getByRole('button', { name: 'Check connection' }).click();
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('button', { name: 'Finish setup' }).click();
	await expect(page).toHaveURL('#/jobs');
	await expect(page.getByRole('heading', { level: 1, name: 'Find jobs' })).toBeFocused();
});

test('a missing or logged-out tool explains the fix and can be checked again', async ({
	page,
	inspect,
	answer
}) => {
	await page.goto('#/setup');
	await answer('check', { ok: false, code: 'not-installed' });
	await page.getByRole('radio', { name: 'Claude Code' }).check();
	await page.getByRole('button', { name: 'Check connection' }).click();
	await expect(page.locator('.problem')).toContainText('The AI tool was not found');
	await expect(page.locator('.problem')).toBeFocused();
	await inspect('setup-not-installed');

	await answer('check', { ok: false, code: 'not-logged-in' });
	await page.getByRole('button', { name: 'Check again' }).click();
	await expect(page.locator('.problem')).toContainText('claude auth login');
	await answer('check', { ok: true, data: true });
	await page.getByRole('button', { name: 'Check again' }).click();
	await expect(page.getByRole('button', { name: 'Next' })).toBeEnabled();
});

test('first visit with Gemini: a new choice needs its own connection check', async ({ page }) => {
	await page.goto('#/setup');
	const next = page.getByRole('button', { name: 'Next' });
	await page.getByRole('radio', { name: 'Claude Code' }).check();
	await page.getByRole('button', { name: 'Check connection' }).click();
	await expect(next).toBeEnabled();
	await page.getByRole('radio', { name: 'Gemini (Antigravity)' }).check();
	await expect(next).toBeDisabled();
	await expect(
		page.getByText('Check that Gemini (Antigravity) is installed and logged in on this computer.')
	).toBeVisible();
	await page.getByRole('button', { name: 'Check connection' }).click();
	await expect(page.getByRole('status')).toHaveText('Gemini (Antigravity) is connected.');
	await next.click();
	await expect(page.getByLabel('Model')).toHaveValue('gemini-4-neon');
	await page.getByLabel('Model').selectOption('Helium (fast)');
	await page.getByRole('button', { name: 'Finish setup' }).click();
	await expect(page).toHaveURL('#/profile/text');
	await page.getByRole('link', { name: 'Settings' }).click();
	await expect(page.getByRole('radio', { name: 'Gemini (Antigravity)' })).toBeChecked();
	await expect(page.getByLabel('Model')).toHaveValue('gemini-helium');
});

test('switching provider during a check ignores the late reply', async ({ page, answer }) => {
	await page.goto('#/setup');
	const release = await answer('check', { ok: true, data: true }, { hold: true });
	const next = page.getByRole('button', { name: 'Next' });
	await page.getByRole('radio', { name: 'Claude Code' }).check();
	await page.getByRole('button', { name: 'Check connection' }).click();
	await expect(page.getByText('Checking…')).toBeVisible();

	await page.getByRole('radio', { name: 'Gemini (Antigravity)' }).check();
	await expect(page.getByText('Checking…')).toHaveCount(0);
	await release();

	await expect(next).toBeDisabled();
	await expect(page.getByText('Claude Code is connected.')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Check connection' })).toBeEnabled();
});

test('settings: the provider is switched by keyboard and kept only when saved', async ({
	page,
	seed,
	inspect
}) => {
	await seed();
	await page.goto('#/settings');
	const [claude, gemini] = ['Claude Code', 'Gemini (Antigravity)'].map((name) =>
		page.getByRole('radio', { name })
	);
	await claude.focus();
	await page.keyboard.press('ArrowDown');
	await expect(gemini).toBeChecked();
	await expect(gemini).toBeFocused();
	await expect(page.getByLabel('Model')).toHaveValue('gemini-4-neon');
	await expect(page.getByLabel('Effort')).toHaveValue('medium');
	await expect(page.getByLabel('Effort').getByRole('option')).toHaveCount(4);
	await inspect('settings-gemini');
	await page.reload();
	await expect(claude).toBeChecked();
	await expect(page.getByLabel('Model')).toHaveValue('sonnet');

	await gemini.check();
	await page.getByRole('button', { name: 'Save settings' }).click();
	await expect(page.getByRole('status')).toHaveText('Settings saved.');
	await page.reload();
	await expect(gemini).toBeChecked();
	await expect(page.getByLabel('Model')).toHaveValue('gemini-4-neon');
	await page.getByRole('button', { name: 'Check connection' }).click();
	await expect(page.getByRole('status')).toHaveText('Gemini (Antigravity) is connected.');
	await claude.check();
	await expect(page.getByText('Gemini (Antigravity) is connected.')).toHaveCount(1);
	await expect(page.getByLabel('Model')).toHaveValue('sonnet');
});

test('settings: a change is saved and the theme choice survives a reload', async ({
	page,
	seed,
	inspect
}, { project }) => {
	await seed();
	await page.goto('#/settings');
	await inspect('settings');
	await page.getByLabel('Effort').selectOption('low');
	await page.getByRole('button', { name: 'Save settings' }).click();
	await expect(page.getByRole('status')).toHaveText('Settings saved.');

	const startsDark = project.name === 'dark';
	const offered = (dark: boolean) =>
		page.getByRole('button', { name: dark ? 'Light theme' : 'Dark theme' });
	await offered(startsDark).click();
	await expect(offered(!startsDark)).toBeVisible();
	await page.reload();
	await expect(offered(!startsDark)).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('data-theme', startsDark ? 'light' : 'dark');
	await expect(page.getByLabel('Effort')).toHaveValue('low');
});

test('the theme button stays readable under the pointer in both themes', async ({ page, seed }) => {
	await seed();
	await page.goto('#/settings');
	const theme = page.getByRole('button', { name: /^(Dark|Light) theme$/ });
	for (const state of ['as it opens', 'switched']) {
		if (state === 'switched') await theme.click();
		await theme.hover();
		const { violations, passes } = await new AxeBuilder({ page })
			.include('button.theme')
			.withRules(['color-contrast'])
			.analyze();
		expect(violations, state).toEqual([]);
		expect(passes, state).toHaveLength(1);
	}
});

test('says so when the browser blocks storage', async ({ page }) => {
	await page.addInitScript(() => {
		indexedDB.open = () => {
			throw new DOMException('denied', 'SecurityError');
		};
	});
	await page.goto('#/');
	await expect(page.getByRole('heading', { name: 'Storage unavailable' })).toBeVisible();
});
