import { greyPhoto } from '../tests/samples';
import { expect, test } from './fixtures';

const upload = {
	name: 'me.png',
	mimeType: 'image/png',
	buffer: Buffer.from(greyPhoto.split(',')[1], 'base64')
};

test('fills in the details, keeps a correction, and saves', async ({ page, seed, inspect }) => {
	await seed();
	await page.goto('#/profile');
	await page.getByRole('link', { name: 'Edit CV details and photo' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await inspect('cv-details-empty');
	await page.getByRole('button', { name: 'Fill in from my profile' }).click();
	await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Alex Müller');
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
	await page.goto('#/profile/cv');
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
	await page.goto('#/profile/cv');
	await answer('cvDetails', { ok: false, code: 'timeout' });
	await page.getByRole('button', { name: 'Fill in again from my profile' }).click();
	await expect(page.getByText('This took too long and was stopped.')).toBeVisible();
	await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Alex Müller');
});

test('asks before unsaved details are left', async ({ page, seed }) => {
	await seed({ cvDetails: true });
	await page.goto('#/profile/cv');
	await page.getByLabel('Name', { exact: true }).fill('Someone else');
	page.once('dialog', (dialog) => dialog.dismiss());
	await page.getByRole('link', { name: 'Records' }).click();
	await expect(page).toHaveURL('#/profile/cv');
});

test('adds, refuses, and removes a photo', async ({ page, seed }) => {
	await seed({ cvDetails: true });
	await page.goto('#/profile/cv');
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
	await expect(page.getByRole('heading', { name: 'Photo' })).toBeVisible();
	await expect(page.getByRole('img', { name: 'Your photo' })).toHaveCount(0);
});
