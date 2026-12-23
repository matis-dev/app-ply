import type { Page } from '@playwright/test';
import { fullCv } from '../tests/long';
import { facts, greyPhoto } from '../tests/samples';
import { templateIds } from '../src/lib/templates';
import { expect, record, test } from './fixtures';

const upload = {
	name: 'me.png',
	mimeType: 'image/png',
	buffer: Buffer.from(greyPhoto.split(',')[1], 'base64')
};

const open = (page: Page, section: string) =>
	page
		.getByRole('navigation', { name: 'Profile sections' })
		.getByRole('link', { name: section })
		.click();
const part = (page: Page, name: string) =>
	page.getByRole('navigation', { name: 'Parts of your CV' }).getByRole('link', { name });

test('fills in the details, keeps a correction, and saves', async ({ page, seed, inspect }) => {
	await seed();
	await page.goto('#/');
	await page.getByRole('link', { name: 'Profile and CV' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Photo and name');
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await inspect('cv-details-empty');
	await page.getByRole('button', { name: 'Fill in from my profile' }).click();
	await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Alex Müller');
	await open(page, 'Experience');
	await page.getByLabel('Employer').first().fill('Hafen Digital AG');
	await page.getByRole('button', { name: 'Save CV details' }).click();
	await expect(page.getByRole('status')).toHaveText('CV details saved.');
	await inspect('cv-details-filled');
	await page.reload();
	await expect(page.getByLabel('Employer').first()).toHaveValue('Hafen Digital AG');
	await expect(page.getByRole('button', { name: 'Save CV details' })).toBeDisabled();
});

test('adds and removes a job with the keyboard', async ({ page, seed }) => {
	await seed({ cvDetails: true });
	await page.goto('#/profile/jobs');
	await page.getByRole('button', { name: 'Add job' }).focus();
	await page.keyboard.press('Enter');
	await expect(page.getByLabel('Job title').last()).toBeFocused();
	await page.keyboard.type('Intern');
	await expect(page.getByRole('group', { name: 'Job 3' })).toBeVisible();
	await page.getByRole('button', { name: 'Remove job 3' }).focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: 'Add job' })).toBeFocused();
	await expect(page.getByRole('group', { name: 'Job 3' })).toHaveCount(0);
});

test('a failed run keeps the details that are there', async ({ page, seed, answer }) => {
	await seed({ cvDetails: true });
	await page.goto('#/profile/person');
	await answer('cvDetails', { ok: false, code: 'timeout' });
	await page.getByRole('button', { name: 'Fill in again from my profile' }).click();
	await expect(page.getByText('This took too long and was stopped.')).toBeVisible();
	await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Alex Müller');
});

test('asks before unsaved details are left', async ({ page, seed }) => {
	await seed({ cvDetails: true });
	await page.goto('#/profile/person');
	await page.getByLabel('Name', { exact: true }).fill('Someone else');
	const asked = page.waitForEvent('dialog');
	const leaving = page.getByRole('link', { name: 'Applications' }).click();
	await (await asked).dismiss();
	await leaving;
	await expect(page).toHaveURL('#/profile/person');
});

test('adds, refuses, and removes a photo', async ({ page, seed }) => {
	await seed({ cvDetails: true });
	await page.goto('#/profile/person');
	const input = page.getByLabel('Photo (PNG, JPEG, or WebP)');
	await input.setInputFiles({ ...upload, buffer: Buffer.from('not an image') });
	await expect(page.getByText('This file could not be used as a photo.')).toBeVisible();
	await input.setInputFiles(upload);
	await expect(page.getByRole('status')).toHaveText('Photo saved.');
	await page.reload();
	await expect(page.getByRole('img', { name: 'Your photo' })).toBeVisible();
	await page.getByRole('button', { name: 'Remove photo' }).click();
	await expect(input).toBeFocused();
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Photo and name' })).toBeVisible();
	await expect(page.getByRole('img', { name: 'Your photo' })).toHaveCount(0);
});

test('a part of the CV opens its section, by mouse and by keyboard', async ({
	page,
	seed,
	inspect
}) => {
	await seed({ cvDetails: true, photo: true });
	await page.goto('#/profile');
	await inspect('profile-person');
	await part(page, 'Edit experience').click();
	await expect(page).toHaveURL('#/profile/jobs');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Experience');
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await expect(part(page, 'Edit experience')).toHaveAttribute('aria-current', 'page');

	await part(page, 'Edit languages').focus();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('#/profile/skills');
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await inspect('profile-skills');
});

test('edits in several sections stay, show on the CV, and are saved together', async ({
	page,
	seed
}) => {
	await seed({ cvDetails: true });
	await page.goto('#/profile/person');
	const cv = page.getByRole('region', { name: 'Page preview' });
	await page.getByLabel('Name', { exact: true }).fill('Alex Neu');
	await expect(cv).toContainText('Alex Neu');
	await open(page, 'Contact');
	await expect(page.getByLabel('Name', { exact: true })).toBeHidden();
	await page.getByLabel('Phone').fill('+49 30 1111111');
	await expect(cv).toContainText('+49 30 1111111');
	const sections = page.getByRole('navigation', { name: 'Profile sections' });
	for (const name of ['Photo and name', 'Contact'])
		await expect(sections.getByRole('link', { name })).toContainText('Unsaved changes');
	await expect(sections.getByRole('link', { name: 'Education' })).not.toContainText('Unsaved');

	await page.getByRole('button', { name: 'Save CV details' }).click();
	await expect(page.getByRole('status')).toHaveText('CV details saved.');
	await page.reload();
	await expect(page.getByLabel('Phone')).toHaveValue('+49 30 1111111');
	await open(page, 'Photo and name');
	await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Alex Neu');
});

test('filling in uses the profile text that was saved a moment before', async ({ page, seed }) => {
	await seed({ cvDetails: true });
	await page.goto('#/profile/text');
	await page.getByRole('textbox', { name: 'Profile text' }).fill('[[fake:rate-limited]]');
	await page.getByRole('button', { name: 'Save profile' }).click();
	await expect(page.getByRole('status')).toHaveText('Profile saved.');
	await open(page, 'Experience');
	await expect(page.getByText('Your profile text has changed')).toBeVisible();
	await page.getByRole('button', { name: 'Fill in again from my profile' }).click();
	await expect(page.locator('.problem')).toContainText('usage limit');
});

for (const [width, template] of [
	...templateIds.map((template) => [1280, template] as const),
	[360, 'styled']
] as const)
	test(`every link lies over its part of the CV: ${template}, ${width} px`, async ({
		page,
		seed
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await seed({ cvDetails: true, photo: true });
		await page.goto('#/profile/person');
		await page.getByLabel('Template').selectOption(template);
		await page.evaluate(() => document.fonts.ready);
		for (const [name, text] of [
			['Edit photo', undefined],
			['Edit name and title', facts.name],
			['Edit about me', facts.summary],
			['Edit experience', facts.jobs[1].employer],
			['Edit education', facts.education[0].title],
			['Edit skills', 'Figma, WCAG'],
			['Edit languages', facts.languages.en],
			['Edit contact', facts.contact.email]
		] as const) {
			const link = (await part(page, name).boundingBox())!;
			expect(Math.min(link.width, link.height), name).toBeGreaterThanOrEqual(24);
			const article = page.getByRole('region', { name: 'Page preview' }).locator('article');
			const block = (await (
				text ? article.getByText(text).first() : article.locator('img')
			).boundingBox())!;
			const inside =
				link.x <= block.x + 1 &&
				link.y <= block.y + 1 &&
				link.x + link.width >= block.x + block.width - 1 &&
				link.y + link.height >= block.y + block.height - 1;
			expect(inside, name).toBe(true);
		}
	});

test('links stay large enough to hit when the window gets smaller', async ({ page, seed }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await seed({ cvDetails: true, photo: true });
	await page.goto('#/profile/person');
	await page.getByLabel('Template').selectOption('plain'); // Its parts are single lines.
	const links = page.getByRole('navigation', { name: 'Parts of your CV' }).getByRole('link');
	await expect(links).toHaveCount(8);
	const preview = page.getByRole('region', { name: 'Page preview' });
	const smallest = () =>
		links.evaluateAll((all) => Math.min(...all.map((link) => link.getBoundingClientRect().height)));
	const before = (await preview.boundingBox())!.width;
	await page.setViewportSize({ width: 360, height: 900 });
	await expect.poll(async () => (await preview.boundingBox())!.width).toBeLessThan(before);
	// Rounding in the browser can take away a hundredth of a pixel.
	await expect.poll(smallest).toBeGreaterThanOrEqual(23.9);
});

/** More than one page holds, in both columns, as in the CV of someone with many years of work. */
const longFacts = {
	...fullCv,
	jobs: ['', '-again'].flatMap((mark) => fullCv.jobs.map((job) => ({ ...job, id: job.id + mark }))),
	skills: [...fullCv.skills, ...fullCv.skills],
	languages: facts.languages
};

for (const template of templateIds)
	test(`a long CV is shown to its last line: ${template}`, async ({ page, seed }) => {
		await seed({ cvDetails: longFacts, photo: true });
		await page.goto('#/profile/person');
		await page.getByLabel('Template').selectOption(template);
		await page.evaluate(() => document.fonts.ready);
		const frame = page.locator('.frame');
		await expect(frame.locator('.cut')).not.toHaveCount(0);
		const { cut, onEdge } = await frame.evaluate((frame) => {
			const { top, bottom, height } = frame.getBoundingClientRect();
			const sheet = height / (frame.querySelectorAll('.cut').length + 1);
			const lines = [...frame.querySelectorAll('article :is(li, p, dt, dd, h2, h3)')];
			const textOf = (found: Element[]) => found.map((line) => line.textContent.trim());
			const pageOf = (y: number) => Math.floor((y - top) / sheet);
			return {
				cut: textOf(lines.filter((line) => line.getBoundingClientRect().bottom > bottom + 1)),
				onEdge: textOf(
					lines.filter((line) =>
						[...line.getClientRects()].some((box) => pageOf(box.top) !== pageOf(box.bottom - 1))
					)
				)
			};
		});
		expect(cut).toEqual([]);
		expect(onEdge).toEqual([]);
	});

test('the template chosen for the CV is kept, and new applications start with it', async ({
	page,
	seed
}) => {
	await seed({ cvDetails: true, records: [record] });
	await page.goto('#/profile/person');
	await page.getByLabel('Template').selectOption('Swiss');
	await expect(page.getByRole('status')).toHaveText(
		'New applications start with this template: Swiss'
	);
	await page.reload();
	await expect(page.getByLabel('Template')).toHaveValue('swiss');
	await page.goto(`#/records/${record.id}/letter`);
	await expect(page.getByRole('radio', { name: 'Swiss' })).toBeChecked();
});
