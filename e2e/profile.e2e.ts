import { makePdf } from '../tests/pdf';
import { expect, test } from './fixtures';

const cv = (lines: string[]) => ({
	name: 'cv.pdf',
	mimeType: 'application/pdf',
	buffer: makePdf(lines)
});

test('builds a profile from a CV, then keeps an edit', async ({ page, seed, inspect }) => {
	await seed({ profile: false });
	await page.goto('#/profile');
	await inspect('profile-empty');
	await page.getByLabel('CV or LinkedIn export (PDF)').setInputFiles(cv(['Ada Example', 'React']));
	await expect(page.getByLabel('Text from your CV')).toHaveValue('Ada Example\nReact');
	await page.getByRole('button', { name: 'Build profile' }).click();
	await expect(page.getByRole('status')).toContainText('Profile built and saved.');

	const profile = page.getByLabel('Profile text');
	await expect(profile).toHaveValue(/Frontend engineer in Brandenburg/);
	await profile.fill('## Skills\nTypeScript, Svelte');
	await expect(page.getByText('Unsaved changes')).toBeVisible();
	await page.getByRole('button', { name: 'Save profile' }).click();
	await expect(page.getByRole('status')).toHaveText('Profile saved.');
	await page.reload();
	await expect(profile).toHaveValue('## Skills\nTypeScript, Svelte');
});

test('a rebuilt profile does not replace the saved one until it is saved', async ({
	page,
	seed
}) => {
	await seed();
	await page.goto('#/profile');
	await page.getByLabel('Text from your CV').fill('New CV');
	await page.getByRole('button', { name: 'Build profile' }).click();
	await expect(page.getByText('Unsaved changes')).toBeVisible();

	page.once('dialog', (dialog) => dialog.dismiss());
	await page.getByRole('link', { name: 'Records' }).click();
	await expect(page).toHaveURL('#/profile');
	page.once('dialog', (dialog) => dialog.accept());
	await page.getByRole('link', { name: 'Records' }).click();
	await expect(page).toHaveURL('#/records');
	await page.getByRole('link', { name: 'Profile' }).click();
	await expect(page.getByLabel('Profile text')).toHaveValue('## Skills\nTypeScript, React');
});

test('a PDF without text, and a failed build, leave a way forward', async ({
	page,
	seed,
	inspect
}) => {
	await seed({ profile: false });
	await page.goto('#/profile');
	await page.getByLabel('CV or LinkedIn export (PDF)').setInputFiles(cv([]));
	await expect(page.locator('.problem')).toContainText('only images');
	await inspect('profile-no-text');
	await page.getByLabel('Text from your CV').fill('[[fake:logged-out]]');
	await page.getByRole('button', { name: 'Build profile' }).click();
	await expect(page.locator('.problem')).toContainText('not logged in');
	await expect(page.locator('.problem')).toBeFocused();
});
