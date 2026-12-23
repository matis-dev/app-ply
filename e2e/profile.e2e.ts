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

test.describe('with scrollbars that take room', () => {
	test.use({ scrollbars: true });

	// At these heights the CV column overflows by less than its scrollbar would take back.
	test('the CV follows the window without shaking or errors', async ({ page, seed }) => {
		await seed({ cvDetails: true, photo: true });
		await page.goto('#/profile');
		const sheet = page.locator('.frame');
		await sheet.locator('article').waitFor();
		// Chrome lists this one among the extension's errors: a size that keeps changing itself.
		const errors = await page.evaluateHandle(() => {
			const seen: string[] = [];
			addEventListener('error', ({ message }) => seen.push(message));
			return seen;
		});
		for (const height of [826, 832, 838]) {
			await page.setViewportSize({ width: 1400, height });
			const { widths, tight } = await sheet.evaluate(async (frame) => {
				const seen = new Set<number>();
				for (let turn = 0; turn < 20; turn++) {
					await new Promise((done) => requestAnimationFrame(done));
					if (turn >= 8) seen.add(frame.clientWidth);
				}
				const column = frame.parentElement!;
				const scrollbar = column.offsetWidth > column.clientWidth;
				const fits = column.scrollHeight <= column.clientHeight;
				return { widths: [...seen], tight: scrollbar && fits };
			});
			expect(widths, `${height}px high`).toHaveLength(1);
			// If this fails, the layout has changed: pick heights where only the scrollbar makes it fit.
			expect(tight, `${height}px high: the CV fits only because of its scrollbar`).toBe(true);
		}
		// These change the preview's width: a tall window, and one too narrow for three columns.
		for (const [width, height] of [
			[1400, 1000],
			[900, 800],
			[1400, 900]
		]) {
			const before = await sheet.evaluate((frame) => frame.clientWidth);
			await page.setViewportSize({ width, height });
			await expect.poll(() => sheet.evaluate((frame) => frame.clientWidth)).not.toBe(before);
		}
		expect(await errors.jsonValue()).toEqual([]);
	});
});
