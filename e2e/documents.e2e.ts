import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { Documents } from '../src/lib/schemas';
import { templateIds } from '../src/lib/templates';
import { fullCv, fullLetter } from '../tests/long';
import { analysis, facts, letterText } from '../tests/samples';
import { contentOf, HARMFUL, makeHostilePdf, makePages, makePdf } from '../tests/pdf';
import {
	APP,
	downloadFrom,
	expect,
	pagesOf,
	record,
	sampleDocuments,
	test,
	withDocuments
} from './fixtures';

const { name, title, contact } = facts;
const longLetter = (times: number) => ({
	...fullLetter,
	body: Array(times).fill(fullLetter.body).join('\n\n')
});
/** High enough to show the whole A4 page beside the form. */
const TALL = { width: 1280, height: 1400 };
const letterPath = `#/records/${record.id}/letter`;
const cvPath = `#/records/${record.id}/cv`;
const preview = (page: Page) => page.getByRole('region', { name: 'Page preview' });

async function textOf(bytes: Buffer, pages = 1) {
	const task = getDocument({ data: new Uint8Array(bytes) });
	const pdf = await task.promise;
	expect(pdf.numPages).toBe(pages);
	const items = [];
	for (let number = 1; number <= pages; number++)
		items.push(...(await (await pdf.getPage(number)).getTextContent()).items);
	await task.destroy();
	return items
		.map((item) => ('str' in item ? item.str + (item.hasEOL ? ' ' : '') : ''))
		.join('')
		.replace(/\s+/g, ' ');
}

test('from an application to a letter that is written, revised, undone, and downloaded', async ({
	page,
	seed,
	inspect
}) => {
	await seed({ cvDetails: true, photo: true, records: [record] });
	await page.goto(`#/records/${record.id}`);
	await page.getByRole('link', { name: 'Write letter' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Cover letter for Nordlicht Software GmbH'
	);
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await expect(page.getByRole('radio', { name: 'German' })).toBeChecked();
	await expect(page.getByRole('button', { name: 'Write letter' })).toBeInViewport({ ratio: 1 });
	await inspect('documents-empty');

	await page.getByRole('button', { name: 'Write letter' }).click();
	await expect(page.getByRole('status')).toHaveText('Text ready. Check it before you send it.');
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toContainText('Letter ready');
	await expect(page.getByLabel('Greeting')).toHaveValue(letterText.greeting);
	await expect(preview(page)).toContainText('Buchungsanwendung in React');
	await expect(page.getByText('Fits on the page.')).toBeVisible();

	await page.getByLabel('What should change?').fill('Mention the reviews.');
	await page.getByRole('button', { name: 'Revise' }).click();
	await expect(preview(page)).toContainText('Beispiele meiner Prüfungen');
	await expect(page.getByLabel('What should change?')).toHaveValue('');
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(preview(page)).not.toContainText('Beispiele meiner Prüfungen');
	await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);

	await page.getByLabel('Closing').fill('Viele Grüße aus Berlin');
	const file = await downloadFrom(page, 'Download PDF');
	expect(file.name).toBe('Alex-Mueller_Anschreiben_Nordlicht-Software-GmbH.pdf');
	const text = await textOf(file.bytes);
	const parts = [
		name.toUpperCase(),
		letterText.greeting,
		'Vielen Dank für Ihre Zeit.',
		'Viele Grüße aus Berlin'
	];
	const positions = parts.map((part) => text.indexOf(part));
	expect(Math.min(...positions), text).toBeGreaterThanOrEqual(0);
	expect(positions).toEqual([...positions].sort((a, b) => a - b));

	await page.reload();
	await expect(page.getByLabel('Closing')).toHaveValue('Viele Grüße aus Berlin');
});

test('keeps German and English apart, and every choice survives a reload', async ({
	page,
	seed
}) => {
	await seed({ cvDetails: true, records: [withDocuments()] });
	await page.goto(letterPath);
	await page.getByRole('radio', { name: 'English' }).check();
	await expect(preview(page)).toContainText('Dear Nordlicht team,');
	await page.getByRole('radio', { name: 'Plain, one column' }).check();
	await page.reload();
	await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
	await expect(page.getByRole('radio', { name: 'Plain, one column' })).toBeChecked();
	await page.getByRole('radio', { name: 'German' }).check();
	await expect(preview(page)).toContainText(letterText.greeting);
});

test('adapts the CV but never its facts', async ({ page, seed }) => {
	await seed({ cvDetails: true, records: [record] });
	await page.goto(cvPath);
	await page.getByRole('button', { name: 'Adapt CV' }).click();
	const sheet = preview(page);
	await expect(sheet).toContainText('Buchungsanwendung in React gebaut.');
	await expect(sheet).toContainText('Berufserfahrung');
	// The stand-in answer leaves this job out.
	await expect(sheet).toContainText('Kiosk Labs');
	await expect(sheet).toContainText('seit 2022');
	await expect(sheet).toContainText('Polnisch, Englisch, Deutsch');

	await page.getByText('Show original').first().click();
	await expect(page.getByText('Built the booking app in React.')).toBeVisible();
	await page.getByLabel('Tasks and results, one per line').first().fill('Eigene Zeile.\n\n');
	await expect(sheet).toContainText('Eigene Zeile.');

	const file = await downloadFrom(page, 'Download PDF');
	expect(file.name).toBe('Alex-Mueller_Lebenslauf_Nordlicht-Software-GmbH.pdf');
	const text = await textOf(file.bytes);
	for (const part of ['KIOSK LABS', '2018 - 2022', 'WEB DEVELOPER', 'EIGENE ZEILE.'])
		expect(text.toUpperCase()).toContain(part);
});

test('a text that is too long blocks the download until it is shortened', async ({
	page,
	seed,
	inspect
}) => {
	await page.setViewportSize(TALL);
	const long = { current: longLetter(2), request: '' };
	await seed({ cvDetails: true, records: [withDocuments({ letter: { de: long } })] });
	await page.goto(letterPath);
	await expect(page.getByText('Too long for the page')).toBeVisible();
	for (const file of ['Download PDF', 'PNG', 'JPEG'])
		await expect(page.getByRole('button', { name: file, exact: true })).toBeDisabled();
	await inspect('documents-too-long');
	await page.getByRole('button', { name: 'Shorten' }).click();
	await expect(page.getByText('Fits on the page.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
});

const again = fullCv.jobs.map((job) => ({ ...job, id: `${job.id}-again` }));
const longCvs = {
	jobs: { ...fullCv, jobs: [...fullCv.jobs, ...again] },
	summary: { ...fullCv, summary: Array(6).fill(fullCv.summary).join('\n') }
};
for (const [template, part] of [
	['editorial', 'letter'],
	['swiss', 'letter'],
	['brief', 'letter'],
	['editorial', 'jobs'],
	['swiss', 'jobs'],
	['brief', 'jobs'],
	// Swiss prints the summary in a column of its own.
	['swiss', 'summary']
] as const)
	test(`a text that is too long is noticed: ${template}, ${part}`, async ({ page, seed }) => {
		const change: Partial<Documents> =
			part === 'letter'
				? { letter: { de: { current: longLetter(3), request: '' } } } // Brief has room for two.
				: { language: 'en', cv: { en: { current: longCvs[part], request: '' } } };
		await seed({ cvDetails: true, records: [withDocuments({ template, ...change })] });
		await page.goto(part === 'letter' ? letterPath : cvPath);
		await expect(page.getByText('Too long for the page')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Download PDF' })).toBeDisabled();
	});

const tooLong = {
	ok: true,
	data: {
		summary: 'Lang.',
		jobs: [{ id: 'job-a', bullets: Array<string>(20).fill('Viel zu lang. '.repeat(20)) }],
		skills: ['React']
	}
} as const;
test('one page: a CV that comes back too long is shortened before it is shown', async ({
	page,
	seed,
	answer
}) => {
	await seed({ cvDetails: true, records: [record] });
	await page.goto(cvPath);
	await expect(page.getByRole('radio', { name: 'One page' })).toBeChecked();
	const release = await answer('cv', tooLong, { hold: true });
	await page.getByRole('button', { name: 'Adapt CV' }).click();
	await release();
	await expect(page.getByRole('status')).toHaveText('Text ready. Check it before you send it.');
	// Only the stand-in's answer to a request for a change says this.
	await expect(preview(page)).toContainText('Ich leite Prüfungen zur Barrierefreiheit');
	await expect(page.getByText('Fits on the page.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
});

test('one page: a CV is shortened twice at most, and then stays blocked', async ({
	page,
	seed,
	answer
}) => {
	await seed({ cvDetails: true, records: [record] });
	await page.goto(cvPath);
	// Each release uncovers the one before it. A fourth request would reach the stand-in, whose text fits.
	const releases = [];
	for (let run = 0; run < 3; run++) releases.unshift(await answer('cv', tooLong, { hold: true }));
	await page.getByRole('button', { name: 'Adapt CV' }).click();
	for (const release of releases) await release();
	await expect(page.getByText('Too long for the page')).toBeVisible();
	await expect(page.getByRole('status')).toHaveText('Text ready. Check it before you send it.');
	await expect(page.getByRole('button', { name: 'Download PDF' })).toBeDisabled();
});

test('one page: when shortening fails, the text is kept and the reason is shown', async ({
	page,
	seed,
	answer
}) => {
	await seed({ cvDetails: true, records: [record] });
	await page.goto(cvPath);
	await answer('cv', { ok: false, code: 'rate-limited' });
	const release = await answer('cv', tooLong, { hold: true });
	await page.getByRole('button', { name: 'Adapt CV' }).click();
	await release();
	await expect(page.locator('.problem')).toContainText('usage limit');
	await expect(page.locator('.problem')).toBeFocused();
	await expect(page.getByRole('status')).not.toContainText('Text ready');
	await expect(preview(page)).toContainText('Viel zu lang.');
	await expect(page.getByText('Too long for the page')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Download PDF' })).toBeDisabled();
});

test('one page: shortening that fails is reported beside the other document', async ({
	page,
	seed,
	answer
}) => {
	await seed({ cvDetails: true, records: [record] });
	await page.goto(cvPath);
	await answer('cv', { ok: false, code: 'rate-limited' });
	const release = await answer('cv', tooLong, { hold: true });
	await page.getByRole('button', { name: 'Adapt CV' }).click();
	await page.getByRole('link', { name: 'Letter', exact: true }).click();
	await release();
	const notice = page.locator('.notice.bad');
	await expect(notice).toContainText('written, but still too long');
	await expect(page.locator('.problem')).toHaveCount(0);
	await page.getByRole('link', { name: 'CV', exact: true }).click();
	await expect(page.locator('.problem')).toContainText('usage limit');
});

test('one page: cancelling while the text is shortened changes nothing', async ({
	page,
	seed,
	answer
}) => {
	const cv = { de: { current: { ...fullCv, summary: 'Mein alter Text.' }, request: '' } };
	await seed({ cvDetails: true, records: [withDocuments({ cv })] });
	await page.goto(cvPath);
	await answer('cv', tooLong, { hold: true }); // The request to shorten waits for good.
	const release = await answer('cv', tooLong, { hold: true });
	await page.getByRole('button', { name: 'Write again' }).click();
	await release();
	await expect(page.getByRole('status')).toHaveText('Too long for one page. Shortening…');
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.locator('.problem')).toContainText('Cancelled');
	await expect(preview(page)).toContainText('Mein alter Text.');
	await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
});

test('one page: a few lines too many only make the type smaller, in the file too', async ({
	page,
	seed
}) => {
	const [first, ...others] = fullCv.jobs;
	const sheet = preview(page);
	const missing = () =>
		sheet
			.locator('.main')
			.evaluate((area) => [area.scrollHeight - area.clientHeight, area.clientHeight]);
	const withBullets = (count: number) => ({
		...fullCv,
		jobs: [{ ...first, bullets: Array<string>(count).fill('One more line.') }, ...others]
	});
	let count = 6;
	const notice = page.getByText('Fits on the page, with slightly smaller type.');
	const change = (bullets: number): Partial<Documents> => ({
		language: 'en',
		cv: { en: { current: withBullets(bullets), request: '' } }
	});
	await seed({ cvDetails: true, records: [withDocuments(change(count))] });
	await page.goto(cvPath);
	const field = page.getByLabel('Tasks and results, one per line').first();
	for (; count < 30 && !(await notice.isVisible()); count++)
		await field.fill(Array(count).fill('One more line.').join('\n'));
	await expect(notice).toBeVisible();
	expect((await missing())[0]).toBeLessThanOrEqual(1);
	const text = await textOf((await downloadFrom(page, 'Download PDF')).bytes);
	expect(text.match(/One more line\./g)).toHaveLength(count - 1);
	expect(text).toContain('Writing unit tests');
});

for (const template of templateIds)
	test(`more pages: a long CV is printed completely, ${template}`, async ({ page, seed }) => {
		const jobs = longCvs.jobs.jobs.map((job, index) => ({ ...job, employer: `Firm ${index}.` }));
		const cv = { en: { current: { ...longCvs.jobs, jobs }, request: '' } };
		const records = [withDocuments({ template, language: 'en', cv })];
		await seed({ cvDetails: true, records });
		await page.goto(cvPath);
		await expect(page.getByText('Too long for the page')).toBeVisible();
		await page.getByRole('radio', { name: 'More pages' }).check();
		await expect(page.getByText('Number of pages: 2')).toBeVisible();
		const text = await textOf((await downloadFrom(page, 'Download PDF')).bytes, 2);
		for (const { employer } of jobs) expect(text).toContain(employer);
		expect(text).toContain(fullCv.languages);
		await page.reload();
		await expect(page.getByRole('radio', { name: 'More pages' })).toBeChecked();
	});

test('more pages: an image shows them below each other', async ({ page, seed }) => {
	const cv = { en: { current: longCvs.jobs, request: '' } };
	await seed({
		cvDetails: true,
		records: [withDocuments({ language: 'en', length: 'more', cv })]
	});
	await page.goto(cvPath);
	const { bytes } = await downloadFrom(page, 'PNG');
	// Width and height, as every PNG file states them at its start.
	expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1653, 2 * 2339]);
});

test('prints hostile text as text', async ({ page, seed }) => {
	const attack = '<img src=x onerror="document.title=1"><script>document.title=2</script>';
	const current = { name, title, contact, ...letterText, body: attack };
	await seed({
		cvDetails: true,
		records: [withDocuments({ letter: { de: { current, request: '' } } })]
	});
	await page.goto(letterPath);
	await expect(preview(page)).toContainText(attack);
	expect(await textOf((await downloadFrom(page, 'Download PDF')).bytes)).toContain('<script>');
	await expect(page).toHaveTitle('Cover letter for Nordlicht Software GmbH · app-ply');
});

test('saves the page as PNG and JPEG', async ({ page, seed }) => {
	await seed({ cvDetails: true, photo: true, records: [withDocuments()] });
	await page.goto(letterPath);
	for (const [button, extension, type] of [
		['PNG', 'png', 'image/png'],
		['JPEG', 'jpg', 'image/jpeg']
	]) {
		const file = await downloadFrom(page, button);
		expect(file.name).toBe(`Alex-Mueller_Anschreiben_Nordlicht-Software-GmbH.${extension}`);
		const image = await page.evaluate(
			async ({ data, type }) => {
				const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
				const bitmap = await createImageBitmap(new Blob([bytes], { type }));
				const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
				context.drawImage(bitmap, 0, 0);
				const { data: pixels } = context.getImageData(0, 0, bitmap.width, bitmap.height);
				let dark = 0;
				for (let index = 0; index < pixels.length; index += 4) if (pixels[index] < 100) dark++;
				return { width: bitmap.width, height: bitmap.height, share: dark / (pixels.length / 4) };
			},
			{ data: file.bytes.toString('base64'), type }
		);
		expect([image.width, image.height]).toEqual([1653, 2339]);
		expect(image.share).toBeGreaterThan(0.005);
	}
});

for (const [state, change] of [
	['letter', {}],
	['cv', { type: 'cv', language: 'en' }],
	['letter-editorial', { template: 'editorial' }],
	[
		'cv-editorial',
		{ type: 'cv', language: 'en', template: 'editorial', photo: { letter: true, cv: true } }
	],
	['letter-swiss', { template: 'swiss' }],
	[
		'cv-swiss',
		{ type: 'cv', language: 'en', template: 'swiss', photo: { letter: true, cv: true } }
	],
	['letter-brief', { template: 'brief' }],
	[
		'cv-brief',
		{ type: 'cv', language: 'en', template: 'brief', photo: { letter: true, cv: true } }
	],
	['letter-plain', { template: 'plain' }],
	['cv-plain', { type: 'cv', language: 'en', template: 'plain', photo: { letter: true, cv: true } }]
] as const satisfies [string, Partial<Documents>][])
	test(`shows a full page: ${state}`, async ({ page, seed, inspect }) => {
		await page.setViewportSize(TALL);
		const letter = { de: { current: fullLetter, request: '' } };
		await seed({ cvDetails: true, photo: true, records: [withDocuments({ letter, ...change })] });
		await page.goto('type' in change ? cvPath : letterPath);
		await expect(page.getByText('Fits on the page.')).toBeVisible();
		await inspect(`documents-${state}`);
	});

test('prints selectable single-page PDFs in Editorial, Swiss, and Brief', async ({
	page,
	seed
}) => {
	await seed({ cvDetails: true, photo: true, records: [withDocuments({ language: 'en' })] });
	await page.goto(cvPath);
	for (const label of ['Editorial', 'Swiss', 'Brief']) {
		await page.getByRole('radio', { name: label }).check();
		await expect(page.getByText('Fits on the page.')).toBeVisible();
		const text = await textOf((await downloadFrom(page, 'Download PDF')).bytes);
		for (const part of [name, 'Experience', 'Oceanography', 'since 2026', 'Dev skills'])
			expect(text, label).toContain(part);
		if (label === 'Brief') {
			const order = ['About me', 'Experience', 'Education', 'Skills'].map((part) =>
				text.indexOf(part)
			);
			expect(Math.min(...order), text).toBeGreaterThanOrEqual(0);
			expect(order).toEqual([...order].sort((a, b) => a - b));
		}
	}
	await page.reload();
	await expect(page.getByRole('radio', { name: 'Brief' })).toBeChecked();
});

test('the preview uses the same letter case as the PDF, and stays in view', async ({
	page,
	seed
}) => {
	const change = { language: 'en', template: 'plain' } as const;
	await seed({ cvDetails: true, records: [withDocuments(change)] });
	await page.goto(cvPath);
	const heading = preview(page).getByRole('heading', { name: 'Experience' });
	await expect(heading).toHaveCSS('text-transform', 'none');
	expect(await textOf((await downloadFrom(page, 'Download PDF')).bytes)).toContain('Experience');
	await page.getByLabel('Skills, one per line').last().scrollIntoViewIfNeeded();
	await expect(page.getByRole('button', { name: 'Download PDF' })).toBeInViewport();
});

test('a missing browser is explained', async ({ page, seed, answer }) => {
	await seed({ cvDetails: true, records: [withDocuments()] });
	await page.goto(letterPath);
	await answer('pdf', { ok: false, code: 'chrome-missing' });
	await page.getByRole('button', { name: 'Download PDF' }).click();
	const problem = page.getByText('Google Chrome or Chromium was not found');
	await expect(problem).toBeVisible();
	await expect(problem.locator('..')).toBeFocused();
	await expect(page.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
});

test('a failed run keeps the text', async ({ page, seed }) => {
	const failing = { ...withDocuments(), postingText: '[[fake:rate-limited]]' };
	await seed({ cvDetails: true, records: [failing] });
	await page.goto(letterPath);
	await page.getByRole('button', { name: 'Write again' }).click();
	await expect(page.getByText("Your subscription's usage limit is reached.")).toBeVisible();
	await expect(preview(page)).toContainText(letterText.greeting);
});

test('leaving in the middle stops the AI tool, keeps the text, and offers the run again', async ({
	page,
	seed
}, { project }) => {
	const id = `documents-${project.name}`;
	const file = join(tmpdir(), `fake-cli-${id}`);
	rmSync(file, { force: true });
	const hanging = { ...withDocuments(), postingText: `[[fake:hang]] [[pid:${id}]]` };
	await seed({ cvDetails: true, records: [hanging] });
	await page.goto(letterPath);
	await page.getByRole('button', { name: 'Write again' }).click();
	await expect(page.getByRole('heading', { name: 'Writing…' })).toBeVisible();
	await expect.poll(() => existsSync(file) && readFileSync(file, 'utf8')).toBeTruthy();
	const pid = Number(readFileSync(file, 'utf8'));
	await page.getByRole('link', { name: 'Analysis' }).click();
	await expect
		.poll(() => {
			try {
				return process.kill(pid, 0);
			} catch {
				return false;
			}
		})
		.toBe(false);
	rmSync(file, { force: true });

	await page.getByRole('link', { name: 'Letter', exact: true }).click();
	await expect(page.getByText('closed before the text was finished')).toBeVisible();
	await expect(page.getByLabel('Greeting')).toHaveValue(letterText.greeting);

	await page.getByRole('button', { name: 'Write again' }).click();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.getByText('Cancelled. Your text is still here.')).toBeVisible();
	rmSync(file, { force: true });
});

test('a run goes on while the other document is looked at', async ({ page, seed, answer }) => {
	await seed({ cvDetails: true, records: [record] });
	await page.goto(letterPath);
	const release = await answer('letter', { ok: true, data: letterText }, { hold: true });
	await page.getByRole('button', { name: 'Write letter' }).click();
	await expect(page.getByRole('heading', { name: 'Writing…' })).toBeVisible();

	await page.getByRole('link', { name: 'CV', exact: true }).click();
	await expect(page.getByText('Your other document is still being written.')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'No CV yet' })).toBeVisible();
	const adapt = page.getByRole('button', { name: 'Adapt CV' });
	await expect(adapt).toBeDisabled();
	await expect(adapt).toHaveAccessibleDescription(
		'You can start once your other document is finished.'
	);
	await release();
	await expect(page.getByRole('status')).toHaveText('Text ready. Check it before you send it.');
	await expect(page.getByRole('heading', { name: 'No CV yet' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Nordlicht' })).toContainText('Letter ready');

	await page.getByRole('link', { name: 'Letter', exact: true }).click();
	await expect(preview(page)).toContainText(letterText.greeting);
	await page.getByRole('link', { name: 'Analysis' }).click();
	await expect(page.getByRole('link', { name: 'Adapt CV' })).toBeVisible();
});

test('a failed run is reported with its own document, and typing goes on', async ({
	page,
	seed,
	answer
}) => {
	const cv = { de: { current: fullCv, request: '' } };
	await seed({ cvDetails: true, records: [withDocuments({ cv })] });
	await page.goto(letterPath);
	const release = await answer('letter', { ok: false, code: 'rate-limited' }, { hold: true });
	await page.getByRole('button', { name: 'Write again' }).click();
	await page.getByRole('link', { name: 'CV', exact: true }).click();
	const about = page.getByLabel('About me');
	await about.fill('Typing');
	await release();
	await expect(page.getByRole('status')).toHaveText(
		'Your other document could not be written. Open it to see why.'
	);
	const notice = page.getByRole('main').getByText('Your other document could not be written.');
	await expect(notice).toBeVisible();
	await expect(page.locator('.problem')).toHaveCount(0);
	await expect(about).toBeFocused();

	await page.getByRole('link', { name: 'Letter', exact: true }).click();
	await expect(page.locator('.problem')).toContainText('usage limit');
	await expect(notice).toHaveCount(0);
});

test('cancelling the other document keeps the keyboard on the page', async ({
	page,
	seed,
	answer
}) => {
	await seed({ cvDetails: true, records: [record] });
	await page.goto(letterPath);
	await answer('letter', { ok: true, data: letterText }, { hold: true });
	await page.getByRole('button', { name: 'Write letter' }).click();
	await page.getByRole('link', { name: 'CV', exact: true }).click();
	await page.getByRole('button', { name: 'Cancel' }).focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('status')).toHaveText('Cancelled. Your text is still here.');
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await expect(page.locator('.problem')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Adapt CV' })).toBeEnabled();
});

for (const [state, cv] of [
	['written', { de: { current: fullCv, request: '' } }],
	['not written yet', {}]
] as const)
	test(`a letter is saved as a letter while the CV is open, ${state}`, async ({
		page,
		seed,
		answer
	}) => {
		await seed({ cvDetails: true, records: [withDocuments({ cv })] });
		await page.goto(letterPath);
		const pdf = Buffer.from('%PDF-1.4').toString('base64');
		const release = await answer('pdf', { ok: true, data: pdf }, { hold: true });
		await page.getByRole('button', { name: 'Download PDF' }).click();
		await page.getByRole('link', { name: 'CV', exact: true }).click();
		await expect(page.getByRole('heading', { level: 1 })).toContainText('CV for');
		const waiting = page.waitForEvent('download');
		await release();
		expect((await waiting).suggestedFilename()).toBe(
			'Alex-Mueller_Anschreiben_Nordlicht-Software-GmbH.pdf'
		);
	});

test('a file that fails is reported with its own document', async ({ page, seed, answer }) => {
	await seed({ cvDetails: true, records: [withDocuments({ cv: {} })] });
	await page.goto(letterPath);
	const release = await answer('pdf', { ok: false, code: 'render-failed' }, { hold: true });
	await page.getByRole('button', { name: 'Download PDF' }).click();
	await page.getByRole('link', { name: 'CV', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('CV for');
	await release();
	await expect(page.getByRole('status')).toContainText('The PDF could not be made.');
	await expect(page.locator('.problem')).toHaveCount(0);
	await page.getByRole('link', { name: 'Letter', exact: true }).click();
	await expect(page.locator('.problem')).toContainText('The PDF could not be made.');
});

test('without CV details it leads to them', async ({ page, seed, inspect }) => {
	await seed({ records: [record] });
	await page.goto(letterPath);
	await inspect('documents-no-details');
	await page.getByRole('link', { name: 'Open your CV details' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Photo and name');
});

test('works with the keyboard alone', async ({ page, seed }) => {
	await seed({ cvDetails: true, records: [withDocuments()] });
	await page.goto(letterPath);
	await page.getByRole('link', { name: 'CV', exact: true }).focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'CV for Nordlicht Software GmbH'
	);
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('radio', { name: 'German' })).toBeFocused();
	await page.keyboard.press('ArrowRight');
	await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('radio', { name: 'One page' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('radio', { name: 'My design' })).toBeFocused();
	for (const label of ['Editorial', 'Swiss', 'Brief', 'Plain, one column']) {
		await page.keyboard.press('ArrowDown');
		await expect(page.getByRole('radio', { name: label })).toBeChecked();
	}
	await expect(page.getByRole('radio', { name: 'Brief' })).toHaveAccessibleDescription(
		'One column with a header band, easy for application systems to read.'
	);
	await page.getByRole('button', { name: 'Download PDF' }).focus();
	const waiting = page.waitForEvent('download');
	await page.keyboard.press('Enter');
	expect((await waiting).suggestedFilename()).toContain('.pdf');
});

test('fits a phone screen', async ({ page, seed, inspect }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await seed({ cvDetails: true, photo: true, records: [withDocuments()] });
	for (const address of ['#/profile/jobs', letterPath, cvPath]) {
		await page.goto(address);
		await page.getByRole('heading', { level: 1 }).waitFor();
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, address).toBeLessThanOrEqual(0);
	}
	await page.goto(letterPath);
	await expect(page.getByText('Fits on the page.')).toBeVisible();
	await inspect('documents-phone');
});

test('shows what the posting asks for beside the letter, and hides it on the CV', async ({
	page,
	seed,
	inspect
}) => {
	await page.setViewportSize(TALL);
	await seed({ cvDetails: true, photo: true, records: [{ ...record, analysis }] });
	await page.goto(letterPath);
	await expect(page.getByRole('heading', { name: 'The posting asks for' })).toBeVisible();
	await expect(
		page.getByText('Add these points by hand if you want to include them.')
	).toBeVisible();
	for (const item of analysis.asksFor!)
		await expect(
			page.locator('form').getByRole('listitem').getByText(item, { exact: true })
		).toBeVisible();

	await page.getByRole('button', { name: 'Write letter' }).click();
	await expect(page.getByText('Fits on the page.')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'The posting asks for' })).toBeVisible();
	await inspect('documents-letter-asks');

	await page.getByRole('link', { name: 'CV', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('CV for');
	await expect(page.getByRole('heading', { name: 'The posting asks for' })).toHaveCount(0);
});

test('hides what the posting asks for on the letter when there is nothing special', async ({
	page,
	seed
}) => {
	const empty = {
		...withDocuments(),
		id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
		analysis: { ...analysis, asksFor: [] }
	};
	await seed({ cvDetails: true, records: [withDocuments(), empty] });
	for (const id of [record.id, empty.id]) {
		await page.goto(`#/records/${id}/letter`);
		await expect(page.getByRole('heading', { level: 1 })).toContainText('Cover letter for');
		await expect(page.getByRole('heading', { name: 'The posting asks for' })).toHaveCount(0);
	}
});

test('renders hostile and long asksFor items safely beside the letter', async ({ page, seed }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	const attack = '<img src=x onerror="document.title=\'pwned\'">';
	const long = 'x'.repeat(300);
	const hostile = { ...withDocuments(), analysis: { ...analysis, asksFor: [attack, long] } };
	await seed({ cvDetails: true, records: [hostile] });
	await page.goto(letterPath);
	await expect(
		page.locator('form').getByRole('listitem').getByText(attack, { exact: true })
	).toBeVisible();
	await expect(
		page.locator('form').getByRole('listitem').getByText(long, { exact: true })
	).toBeVisible();
	await expect(page.locator('form img')).toHaveCount(0);
	await expect(page).toHaveTitle('Cover letter for Nordlicht Software GmbH · app-ply');
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('lists unknown numbers in a letter, marks ones from the posting, and downloads normally', async ({
	page,
	seed,
	inspect
}) => {
	await page.setViewportSize(TALL);
	const body = `${letterText.body}\n\nIch bringe 8 Jahre Erfahrung mit und stelle mir 65.000 € vor.`;
	const letter = { de: { current: { name, title, contact, ...letterText, body }, request: '' } };
	const withNumbers = {
		...withDocuments({ letter }),
		postingText: 'Senior Frontend Engineer in Berlin. Gehalt: 65.000 € im Jahr.'
	};
	await seed({ cvDetails: true, photo: true, records: [withNumbers] });
	await page.goto(letterPath);

	const note = page.getByRole('region', { name: 'Numbers to check' });
	await expect(note).toBeVisible();
	const items = note.getByRole('listitem');
	await expect(items).toHaveCount(2);
	await expect(items.nth(0)).toContainText('Ich bringe 8 Jahre Erfahrung mit');
	await expect(items.nth(0).locator('strong')).toHaveText('8');
	await expect(items.nth(0)).not.toContainText('The posting has this number.');
	await expect(items.nth(1)).toContainText('65.000 €');
	await expect(items.nth(1).locator('strong')).toHaveText('65.000');
	await expect(items.nth(1)).toContainText('The posting has this number.');

	const noteTop = await note.evaluate((el) => el.getBoundingClientRect().top);
	const previewTop = await preview(page).evaluate((el) => el.getBoundingClientRect().top);
	expect(noteTop).toBeLessThan(previewTop);

	for (const button of ['Download PDF', 'PNG', 'JPEG'])
		await expect(page.getByRole('button', { name: button, exact: true })).toBeEnabled();
	await inspect('documents-letter-numbers');
});

test('follows edits to unknown numbers without announcing, and downloads normally', async ({
	page,
	seed
}) => {
	const body = `${letterText.body}\n\nIch bringe 8 Jahre Erfahrung mit und stelle mir 65.000 € vor.`;
	const letter = { de: { current: { name, title, contact, ...letterText, body }, request: '' } };
	await seed({ cvDetails: true, records: [withDocuments({ letter })] });
	await page.goto(letterPath);

	const note = page.getByRole('region', { name: 'Numbers to check' });
	await expect(note.getByRole('listitem')).toHaveCount(2);
	await expect(page.getByRole('status')).toHaveText('');

	const field = page.getByLabel('Letter');
	await field.fill(letterText.body);
	await expect(note).toHaveCount(0);
	await expect(page.getByRole('status')).toHaveText('');

	await field.fill(`${letterText.body}\n\nNoch 9 Projekte geleitet.`);
	await expect(note).toBeVisible();
	await expect(note.getByRole('listitem')).toContainText('Noch 9 Projekte geleitet.');
	await expect(page.getByRole('status')).toHaveText('');

	const file = await downloadFrom(page, 'Download PDF');
	expect(await textOf(file.bytes)).not.toContain('Numbers to check');
});

test('matches number spellings from CV details and flags unknown numbers in CV bullets', async ({
	page,
	seed
}) => {
	const cvDetails = {
		...facts,
		jobs: [
			{ ...facts.jobs[0], bullets: ['Served 1.000 clinics.', ...facts.jobs[0].bullets] },
			...facts.jobs.slice(1)
		]
	};
	const cv = {
		en: {
			current: {
				...fullCv,
				summary: 'Built tools for 1,000 teams and 1000 clinics.',
				jobs: [
					{ ...fullCv.jobs[0], bullets: ['Reduced load time by 35%.', ...fullCv.jobs[0].bullets] },
					...fullCv.jobs.slice(1)
				]
			},
			request: ''
		}
	};
	const letter = {
		de: {
			current: {
				name,
				title,
				contact,
				...letterText,
				body: `${letterText.body}\n\nFür 1,000 Teams und 1000 Kliniken gearbeitet.`
			},
			request: ''
		}
	};
	await seed({ cvDetails, records: [withDocuments({ language: 'en', cv, letter })] });
	await page.goto(cvPath);

	const note = page.getByRole('region', { name: 'Numbers to check' });
	await expect(note).toBeVisible();
	await expect(note.getByRole('listitem')).toHaveCount(1);
	await expect(note.getByRole('listitem')).toContainText('Reduced load time by 35%.');
	await expect(note.getByRole('listitem').locator('strong')).toHaveText('35');

	await page.getByRole('link', { name: 'Letter', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'No letter yet' })).toBeVisible();
	await page.getByRole('radio', { name: 'German' }).check();
	await expect(preview(page)).toContainText('Für 1,000 Teams und 1000 Kliniken');
	expect(await note.count()).toBe(0);
});

test('clears the note at once when switching documents or languages, and hides it when clean', async ({
	page,
	seed
}) => {
	const withDigit = {
		name,
		title,
		contact,
		...letterText,
		body: `${letterText.body}\n\nMit 8 Jahren Erfahrung.`
	};
	await seed({
		cvDetails: true,
		records: [
			withDocuments({
				letter: {
					de: { current: withDigit, request: '' },
					en: sampleDocuments.letter.en
				},
				cv: { de: { current: fullCv, request: '' } }
			})
		]
	});
	await page.goto(letterPath);
	const note = page.getByRole('region', { name: 'Numbers to check' });
	await expect(note).toBeVisible();

	// Counted once, as soon as the other text shows: a retry would also accept a note that lingers.
	await page.getByRole('radio', { name: 'English' }).check();
	await expect(preview(page)).toContainText('Dear Nordlicht team,');
	expect(await note.count()).toBe(0);

	await page.getByRole('radio', { name: 'German' }).check();
	await expect(preview(page)).toContainText('Mit 8 Jahren Erfahrung.');
	expect(await note.count()).toBe(1);

	await page.getByRole('link', { name: 'CV', exact: true }).click();
	await expect(preview(page)).toContainText('I am a software developer');
	expect(await note.count()).toBe(0);
});

test('wraps long words beside numbers and keeps the field still at 360 px', async ({
	page,
	seed
}) => {
	await page.setViewportSize({ width: 360, height: 740 });
	const longWord = 'x'.repeat(300);
	const body = `${letterText.body}\n\n${longWord} 42`;
	const letter = { de: { current: { name, title, contact, ...letterText, body }, request: '' } };
	await seed({ cvDetails: true, records: [withDocuments({ letter })] });
	await page.goto(letterPath);
	const note = page.getByRole('region', { name: 'Numbers to check' });
	await expect(note).toContainText('42');
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);

	await seed({ cvDetails: true, records: [withDocuments()] });
	await page.goto(letterPath);
	const field = page.getByLabel('Letter');
	await field.scrollIntoViewIfNeeded();
	expect(await note.count()).toBe(0);
	const downloadsBottom = await page
		.getByRole('button', { name: 'Download PDF' })
		.evaluate((el) => el.getBoundingClientRect().bottom);
	expect(downloadsBottom).toBeLessThan(0);
	const topBefore = await field.evaluate((el) => el.getBoundingClientRect().top);
	await field.fill(`${letterText.body}\n\nIch habe 8 Jahre Erfahrung.`);
	await expect(note).toBeVisible();
	const topAfter = await field.evaluate((el) => el.getBoundingClientRect().top);
	expect(Math.abs(topAfter - topBefore)).toBeLessThanOrEqual(1);
});

const BOTH = 'Download letter and CV as one PDF';

for (const template of templateIds)
	test(`one PDF: matches the separate letter and CV page for page, ${template}`, async ({
		page,
		seed
	}) => {
		test.slow();
		await seed({
			cvDetails: true,
			photo: true,
			records: [withDocuments({ template, language: 'en' })]
		});
		await page.goto(letterPath);
		const both = page.getByRole('button', { name: BOTH, exact: true });
		await expect(both).toBeEnabled();
		const letterFile = await downloadFrom(page, 'Download PDF');
		const combined = await downloadFrom(page, BOTH);
		await page.getByRole('link', { name: 'CV', exact: true }).click();
		await expect(page.getByRole('heading', { level: 1 })).toContainText('CV for');
		const cvFile = await downloadFrom(page, 'Download PDF');
		await expect(both).toBeEnabled();
		const combinedFromCv = await downloadFrom(page, BOTH);

		const separate = [...(await pagesOf(letterFile.bytes)), ...(await pagesOf(cvFile.bytes))];
		expect(await pagesOf(combined.bytes)).toEqual(separate);
		expect(await pagesOf(combinedFromCv.bytes)).toEqual(separate);
	});

test('one PDF: keeps all pages of a longer CV', async ({ page, seed }) => {
	test.slow();
	const cv = { en: { current: longCvs.jobs, request: '' } };
	await seed({
		cvDetails: true,
		photo: true,
		records: [withDocuments({ language: 'en', length: 'more', cv })]
	});
	await page.goto(letterPath);
	const both = page.getByRole('button', { name: BOTH, exact: true });
	await expect(both).toBeEnabled();
	const letterFile = await downloadFrom(page, 'Download PDF');
	const combined = await downloadFrom(page, BOTH);
	await page.getByRole('link', { name: 'CV', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('CV for');
	const cvFile = await downloadFrom(page, 'Download PDF');

	const pages = await pagesOf(combined.bytes);
	expect(pages).toHaveLength(3);
	expect(pages).toEqual([...(await pagesOf(letterFile.bytes)), ...(await pagesOf(cvFile.bytes))]);
});

test('one PDF: uses the application file name in German and English from both pages', async ({
	page,
	seed
}) => {
	test.slow();
	const cv = { de: { current: fullCv, request: '' }, en: { current: fullCv, request: '' } };
	await seed({ cvDetails: true, records: [withDocuments({ cv })] });
	await page.goto(letterPath);
	const both = page.getByRole('button', { name: BOTH, exact: true });
	await expect(both).toBeEnabled();
	expect((await downloadFrom(page, BOTH)).name).toBe(
		'Alex-Mueller_Bewerbung_Nordlicht-Software-GmbH.pdf'
	);

	await page.getByRole('link', { name: 'CV', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('CV for');
	await expect(both).toBeEnabled();
	expect((await downloadFrom(page, BOTH)).name).toBe(
		'Alex-Mueller_Bewerbung_Nordlicht-Software-GmbH.pdf'
	);

	await page.getByRole('radio', { name: 'English' }).check();
	await expect(both).toBeEnabled();
	expect((await downloadFrom(page, BOTH)).name).toBe(
		'Alex-Mueller_Application_Nordlicht-Software-GmbH.pdf'
	);

	await page.getByRole('link', { name: 'Letter', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Cover letter for');
	await expect(both).toBeEnabled();
	expect((await downloadFrom(page, BOTH)).name).toBe(
		'Alex-Mueller_Application_Nordlicht-Software-GmbH.pdf'
	);
});

test('one PDF: a letter that is too long disables it on the CV page until a template fits', async ({
	page,
	seed
}) => {
	const letter = { de: { current: longLetter(2), request: '' } };
	const cv = { de: { current: fullCv, request: '' } };
	await seed({ cvDetails: true, records: [withDocuments({ letter, cv })] });
	await page.goto(cvPath);
	const both = page.getByRole('button', { name: BOTH, exact: true });
	await expect(both).toBeDisabled();
	await expect(both).toHaveAccessibleDescription('The letter is too long for one page.');
	await expect(page.getByText('The letter is too long for one page.')).toBeVisible();

	await page.getByRole('radio', { name: 'Brief' }).check();
	await expect(both).toBeEnabled();
	await expect(both).not.toHaveAttribute('aria-describedby');
});

test('one PDF: a CV that is too long disables it on the letter page until More pages is chosen', async ({
	page,
	seed
}) => {
	const cv = { en: { current: longCvs.jobs, request: '' } };
	await seed({ cvDetails: true, records: [withDocuments({ language: 'en', cv })] });
	await page.goto(letterPath);
	const both = page.getByRole('button', { name: BOTH, exact: true });
	await expect(both).toBeDisabled();
	await expect(both).toHaveAccessibleDescription('The CV is too long for one page.');

	await page.getByRole('link', { name: 'CV', exact: true }).click();
	await page.getByRole('radio', { name: 'More pages' }).check();
	await expect(both).toBeEnabled();

	await page.getByRole('link', { name: 'Letter', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Cover letter for');
	await expect(both).toBeEnabled();
});

test('one PDF: says when the other document is missing or only in the other language', async ({
	page,
	seed
}) => {
	await seed({ cvDetails: true, records: [withDocuments()] });
	await page.goto(letterPath);
	const both = page.getByRole('button', { name: BOTH, exact: true });
	await expect(both).toBeDisabled();
	await expect(both).toHaveAccessibleDescription('There is no CV in German yet, only in English.');

	await seed({ cvDetails: true, records: [withDocuments({ cv: {} })] });
	await page.goto(letterPath);
	await expect(both).toBeDisabled();
	await expect(both).toHaveAccessibleDescription('There is no CV yet.');
});

test('one PDF: waits while the other document is being written', async ({ page, seed, answer }) => {
	const cv = { de: { current: fullCv, request: '' } };
	await seed({ cvDetails: true, records: [withDocuments({ cv })] });
	await page.goto(letterPath);
	const release = await answer('letter', { ok: true, data: letterText }, { hold: true });
	await page.getByRole('button', { name: 'Write again' }).click();
	await page.getByRole('link', { name: 'CV', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('CV for');

	const both = page.getByRole('button', { name: BOTH, exact: true });
	await expect(both).toBeDisabled();
	await expect(both).toHaveAccessibleDescription(
		'You can download both once your other document is finished.'
	);

	await release();
	await expect(both).toBeEnabled();
});

test('one PDF: shows an error without saving a file, and keeps focus on the other document', async ({
	page,
	seed,
	answer
}) => {
	await seed({ cvDetails: true, records: [withDocuments({ language: 'en' })] });
	await page.goto(letterPath);
	const both = page.getByRole('button', { name: BOTH, exact: true });
	await expect(both).toBeEnabled();

	let downloaded = false;
	page.on('download', () => (downloaded = true));
	await answer('pdf', { ok: false, code: 'render-failed' });
	await both.click();
	await expect(page.locator('.problem')).toContainText('The PDF could not be made.');
	await expect(page.locator('.problem')).toBeFocused();
	expect(downloaded).toBe(false);
	await expect(both).toBeEnabled();

	const release = await answer('pdf', { ok: false, code: 'render-failed' }, { hold: true });
	await both.click();
	await page.getByRole('link', { name: 'CV', exact: true }).click();
	const about = page.getByLabel('About me');
	await about.focus();
	await release();
	await expect(page.getByRole('status')).toContainText('The PDF could not be made.');
	await expect(page.locator('.problem')).toHaveCount(0);
	await expect(about).toBeFocused();
	expect(downloaded).toBe(false);

	await page.getByRole('link', { name: 'Letter', exact: true }).click();
	await expect(page.locator('.problem')).toContainText('The PDF could not be made.');
});

test('one PDF: Tab from JPEG reaches the button and Enter downloads', async ({ page, seed }) => {
	await seed({ cvDetails: true, records: [withDocuments({ language: 'en' })] });
	await page.goto(letterPath);
	const both = page.getByRole('button', { name: BOTH, exact: true });
	await expect(both).toBeEnabled();

	await page.getByRole('button', { name: 'JPEG', exact: true }).focus();
	await page.keyboard.press('Tab');
	await expect(both).toBeFocused();
	const waiting = page.waitForEvent('download');
	await page.keyboard.press('Enter');
	expect((await waiting).suggestedFilename()).toBe(
		'Alex-Mueller_Application_Nordlicht-Software-GmbH.pdf'
	);
});

/** Two made-up certificates, the second one with two pages. */
const certificates = [
	{ id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0fc001', name: 'Arbeitszeugnis', pdf: makePdf(['Work']) },
	{
		id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0fc002',
		name: 'Master of Science',
		pdf: makePages([['Degree'], ['Grades']])
	}
];
const [work, degree] = certificates;
const inEnglish = withDocuments({ language: 'en' });

test('certificates: all are ticked until the owner chooses, for each application', async ({
	page,
	seed,
	inspect
}) => {
	const other = { ...inEnglish, id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0009' };
	await seed({ cvDetails: true, records: [inEnglish, other], certificates });
	await page.goto(letterPath);
	const first = page.getByRole('checkbox', { name: 'Arbeitszeugnis Number of pages: 1' });
	const second = page.getByRole('checkbox', { name: 'Master of Science Number of pages: 2' });
	await expect(first).toBeChecked();
	await expect(second).toBeChecked();
	await first.focus();
	await page.keyboard.press('Space');
	await expect(first).not.toBeChecked();
	await expect(page.getByRole('button', { name: BOTH, exact: true })).toBeEnabled();
	await inspect('documents-certificates');

	await page.goto(cvPath);
	await expect(second).toBeChecked();
	await expect(first).not.toBeChecked();
	await page.goto(`#/records/${other.id}/letter`);
	await expect(first).toBeChecked();
	await expect(second).toBeChecked();
});

test('certificates: follow the CV in the order of the list', async ({ page, seed }) => {
	test.slow();
	await seed({ cvDetails: true, records: [inEnglish], certificates });
	await page.goto(letterPath);
	const both = page.getByRole('button', { name: BOTH, exact: true });
	const boxes = page.getByRole('group', { name: 'Certificates to add' }).getByRole('checkbox');
	await expect(both).toBeEnabled();
	const all = await downloadFrom(page, BOTH);
	expect(all.name).toBe('Alex-Mueller_Application_Nordlicht-Software-GmbH.pdf');
	for (const box of await boxes.all()) await box.uncheck();
	await expect(both).toBeEnabled();
	const without = await pagesOf((await downloadFrom(page, BOTH)).bytes);
	expect(without).toHaveLength(2);
	const [workPages, degreePages] = [await pagesOf(work.pdf), await pagesOf(degree.pdf)];
	expect(await pagesOf(all.bytes)).toEqual([...without, ...workPages, ...degreePages]);

	await page.goto('#/profile/certificates');
	await page.getByRole('button', { name: 'Move up Master of Science' }).click();
	await expect(page.getByRole('status')).toHaveText('Master of Science is now number 1 of 2.');
	await page.goto(cvPath);
	await expect(both).toBeEnabled();
	for (const box of await boxes.all()) await box.check();
	await expect(both).toBeEnabled();
	const moved = await downloadFrom(page, BOTH);
	expect(await pagesOf(moved.bytes)).toEqual([...without, ...degreePages, ...workPages]);
});

test('certificates: no script or embedded file reaches the downloaded file', async ({
	page,
	seed
}) => {
	const pdf = makeHostilePdf();
	const before = pdf.toString('latin1');
	expect(HARMFUL.filter((word) => !before.includes(word))).toEqual([]);
	await seed({ cvDetails: true, records: [inEnglish], certificates: [{ ...work, pdf }] });
	await page.goto(letterPath);
	await expect(page.getByRole('button', { name: BOTH, exact: true })).toBeEnabled();
	const { bytes } = await downloadFrom(page, BOTH);
	expect(await textOf(bytes, 3)).toContain('Certificate text');
	const after = await contentOf(bytes);
	expect(HARMFUL.filter((word) => after.includes(word))).toEqual([]);
	expect(after).toContain('Signed by Ada');
});

test('certificates: one that is gone stops the download instead of being left out', async ({
	page,
	seed,
	context
}) => {
	await seed({ cvDetails: true, records: [inEnglish], certificates });
	await page.goto(letterPath);
	const both = page.getByRole('button', { name: BOTH, exact: true });
	await expect(both).toBeEnabled();
	const tab = await context.newPage();
	await tab.goto(`${APP}#/profile/certificates`);
	await tab.getByRole('button', { name: 'Remove Arbeitszeugnis' }).click();
	await expect(tab.getByRole('status')).toHaveText('Arbeitszeugnis removed.');
	await tab.close();

	let downloaded = false;
	page.on('download', () => (downloaded = true));
	await both.click();
	await expect(page.locator('.problem')).toContainText('A certificate could not be added');
	await expect(page.locator('.problem')).toBeFocused();
	expect(downloaded).toBe(false);
	await page.reload();
	await expect(both).toBeEnabled();
	const { bytes } = await downloadFrom(page, BOTH);
	expect((await pagesOf(bytes)).slice(2)).toEqual(await pagesOf(degree.pdf));
});
