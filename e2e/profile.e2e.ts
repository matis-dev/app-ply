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
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Profile text');
	await inspect('profile-empty');
	await page.getByLabel('CV or LinkedIn export (PDF)').setInputFiles(cv(['Ada Example', 'React']));
	await expect(page.getByLabel('Text from your CV')).toHaveValue('Ada Example\nReact');
	await page.getByRole('button', { name: 'Build profile' }).click();
	await expect(page.getByRole('status')).toContainText('Profile built and saved.');

	await expect(page.getByRole('link', { name: 'Next: check your CV details' })).toBeVisible();
	const profile = page.getByRole('textbox', { name: 'Profile text' });
	await expect(profile).toHaveValue(/Frontend engineer in Brandenburg/);
	await profile.fill('## Skills\nTypeScript, Svelte');
	await expect(page.getByText('Unsaved changes').last()).toBeVisible();
	await page.getByRole('button', { name: 'Save profile' }).click();
	await expect(page.getByRole('status')).toHaveText('Profile saved.');
	await page.goto('#/profile/text');
	await expect(profile).toHaveValue('## Skills\nTypeScript, Svelte');
});

test('a rebuilt profile does not replace the saved one until it is saved', async ({
	page,
	seed
}) => {
	await seed();
	await page.goto('#/profile/text');
	await page.getByLabel('Text from your CV').fill('New CV');
	await page.getByRole('button', { name: 'Build profile' }).click();
	await expect(page.getByText('Unsaved changes').last()).toBeVisible();

	// Waiting for the question itself: the address is the same before and after a refusal.
	const asked = page.waitForEvent('dialog');
	const leaving = page.getByRole('link', { name: 'Applications' }).click();
	await (await asked).dismiss();
	await leaving;
	await expect(page).toHaveURL('#/profile/text');
	page.once('dialog', (dialog) => dialog.accept());
	await page.getByRole('link', { name: 'Applications' }).click();
	await expect(page).toHaveURL('#/records');
	await page.goto('#/profile/text');
	await expect(page.getByRole('textbox', { name: 'Profile text' })).toHaveValue(
		'## Skills\nTypeScript, React'
	);
});

test('a PDF without text, and a failed build, leave a way forward', async ({
	page,
	seed,
	inspect
}) => {
	await seed({ profile: false });
	await page.goto('#/profile/text');
	await page.getByLabel('CV or LinkedIn export (PDF)').setInputFiles(cv([]));
	await expect(page.locator('.problem')).toContainText('only images');
	await inspect('profile-no-text');
	await page.getByLabel('Text from your CV').fill('[[fake:logged-out]]');
	await page.getByRole('button', { name: 'Build profile' }).click();
	await expect(page.locator('.problem')).toContainText('not logged in');
	await expect(page.locator('.problem')).toBeFocused();
});
