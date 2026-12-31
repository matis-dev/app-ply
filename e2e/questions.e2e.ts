import type { Page } from '@playwright/test';
import type { ApplicationQuestions, ApplicationRecord, Question } from '../src/lib/schemas';
import { questions, questionsFound } from '../tests/samples';
import { APP, expect, fillStorage, readRecord, record, test } from './fixtures';

const path = `#/records/${record.id}/questions`;
const [first, second, third] = questions;
const form =
	'Answer only one.\n1. Describe a time you changed a product request.\n2. What have you gone deep on?\n3. What is your salary expectation?';
const answered: Question = {
	...first,
	details: 'Sales wanted a pop-up on 14 pages.',
	answer: { current: 'I replaced a pop-up on 14 pages. Returns fell by 37 percent.', request: '' }
};
const withQuestions = (
	list: Question[] = questions,
	change: Partial<ApplicationQuestions> = {},
	base: Partial<ApplicationRecord> = {}
): ApplicationRecord => ({
	...record,
	...base,
	questions: { pasted: '', list, running: false, ...change }
});
const stored = async (page: Page) => (await readRecord(page, record.id))?.questions;
const status = (page: Page) => page.getByRole('status');
const paste = (page: Page) => page.getByLabel('Questions from the form');
const notes = (page: Page) => page.getByRole('textbox', { name: 'Your notes for this answer' });
const answerField = (page: Page) => page.getByRole('textbox', { name: 'Your answer' });
const noOverflow = async (page: Page) =>
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		)
	).toBeLessThanOrEqual(0);

test('from a pasted form to an answer that is written, edited, revised, undone, and copied', async ({
	page,
	context,
	seed
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await seed({ cvDetails: true, records: [record] });
	await page.goto(`#/records/${record.id}`);
	await page
		.getByRole('navigation', { name: 'Views of this application' })
		.getByRole('link', { name: 'Questions' })
		.click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Questions for Nordlicht Software GmbH'
	);
	const read = page.getByRole('button', { name: 'Read the questions' });
	await expect(read).toBeDisabled();
	await paste(page).fill(form);
	await expect.poll(async () => (await stored(page))?.pasted).toBe(form);
	await read.click();

	await expect(status(page)).toHaveText('Questions added: 3');
	await expect(page.getByRole('heading', { name: 'Question 1' })).toBeFocused();
	await expect(page.getByRole('heading', { name: /^Question \d$/ })).toHaveCount(3);
	await expect(page.getByText('For all questions: Answer only one of the questions.')).toHaveCount(
		3
	);
	await expect(page.getByText('For this answer: Four paragraphs or less.')).toHaveCount(2);
	await expect(page.getByText('Recommended', { exact: true })).toHaveCount(1);
	await expect(paste(page)).toHaveValue('');

	// The recommended one is open. The fact has nothing to open.
	await expect(page.getByText(first.experience)).toBeVisible();
	await expect(page.getByText(first.asks[0])).toBeVisible();
	await expect(page.getByText('Yours to answer.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Answer question 3' })).toHaveCount(0);

	await notes(page).fill('Sales wanted a pop-up.');
	await page.getByRole('button', { name: 'Write answer' }).click();
	await expect(status(page)).toHaveText('Answer ready. Check every claim before you send it.');
	await expect(answerField(page)).toBeFocused();
	await expect(answerField(page)).toHaveValue(/^At Hafen Digital, sales asked/);
	await expect(answerField(page)).toHaveAccessibleDescription(/^Words: \d+ · Characters: \d+/);

	await answerField(page).fill('My own words.');
	await expect(page.getByText('Words: 3 · Characters: 13')).toBeVisible();
	await expect
		.poll(async () => (await stored(page))?.list[0].answer?.current)
		.toBe('My own words.');

	const revise = page.getByRole('button', { name: 'Revise' });
	await expect(revise).toBeDisabled();
	await page.getByLabel('What should change?').fill('Shorter, please.');
	await revise.click();
	await expect(answerField(page)).toHaveValue(/After 12 recordings/);
	await expect(page.getByLabel('What should change?')).toHaveValue('');

	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(answerField(page)).toHaveValue('My own words.');
	await expect(answerField(page)).toBeFocused();
	await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);

	await page.getByRole('button', { name: 'Copy answer' }).click();
	await expect(status(page)).toHaveText('Copied.');
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('My own words.');

	await page.reload();
	await expect(notes(page)).toHaveValue('Sales wanted a pop-up.');
	await expect(answerField(page)).toHaveValue('My own words.');
});

test('sends the notes of one question, the profile, and the analysis, but not the private notes', async ({
	page,
	seed
}) => {
	const details = { details: 'NOTES_FOR_TWO' };
	const list = [answered, { ...second, ...details }, third];
	await seed({ cvDetails: true, records: [withQuestions(list, {}, { notes: 'PRIVATE_NOTE' })] });
	await page.goto(path);
	await page.evaluate(() => {
		const sent: { task: string; body: Record<string, unknown> }[] = [];
		Object.assign(globalThis, { sent });
		const connect = chrome.runtime.connectNative.bind(chrome.runtime);
		chrome.runtime.connectNative = (name) => {
			const port = connect(name);
			const post = port.postMessage.bind(port);
			port.postMessage = (message: (typeof sent)[number]) => {
				sent.push(message);
				post(message);
			};
			return port;
		};
	});
	await page.getByRole('button', { name: 'Answer question 2' }).click();
	await page.getByRole('button', { name: 'Write answer' }).click();
	await expect(status(page)).toHaveText(/^Answer ready/);
	await paste(page).fill('Why us?');
	await page.getByRole('button', { name: 'Read the questions' }).click();
	await expect(status(page)).toHaveText('These questions are already here.');

	const sent = await page.evaluate(
		() =>
			(globalThis as unknown as { sent: { task: string; body: Record<string, unknown> }[] }).sent
	);
	expect(sent.map(({ task }) => task)).toEqual(['answer', 'questions']);
	expect(sent[0].body.details).toBe('NOTES_FOR_TWO');
	expect(Object.keys(sent[1].body).sort()).toEqual(['analysis', 'profile', 'section', 'settings']);
	expect(JSON.stringify(sent)).not.toContain('PRIVATE_NOTE');
	expect(JSON.stringify(sent)).not.toContain(answered.details);
});

test('a second paste keeps the answers, and adds only what is new', async ({
	page,
	seed,
	answer
}) => {
	await seed({ records: [withQuestions([answered])] });
	await page.goto(path);
	await expect(answerField(page)).toHaveValue(answered.answer!.current);
	await paste(page).fill(form);
	await page.getByRole('button', { name: 'Read the questions' }).click();
	await expect(status(page)).toHaveText('Questions added: 2');
	await expect(page.getByRole('heading', { name: 'Question 2' })).toBeFocused();
	expect((await stored(page))?.list[0]).toEqual(answered);

	await answer('questions', { ok: true, data: { shared: '', questions: [] } });
	await paste(page).fill('Upload your CV here.');
	await page.getByRole('button', { name: 'Read the questions' }).click();
	await expect(status(page)).toContainText('No question was found in this text.');
	await expect(paste(page)).toHaveValue('Upload your CV here.');
	await expect(page.getByRole('heading', { name: /^Question \d$/ })).toHaveCount(3);
});

test('a form with more questions than fit says how many were left out, and keeps the text', async ({
	page,
	seed,
	answer
}) => {
	await seed({ records: [withQuestions([])] });
	await page.goto(path);
	const many = Array.from({ length: 45 }, (_, index) => ({
		...questionsFound.questions[0],
		text: `Question text ${index}`
	}));
	await answer('questions', { ok: true, data: { shared: '', questions: many } });
	await paste(page).fill(form);
	await page.getByRole('button', { name: 'Read the questions' }).click();
	await expect(status(page)).toContainText('Not added: 15.');
	await expect(paste(page)).toHaveValue(form);
	expect((await stored(page))?.list).toHaveLength(30);
});

test('a question that nothing supports waits for notes, and says so', async ({ page, seed }) => {
	await seed({ records: [withQuestions([second])] });
	await page.goto(path);
	const write = page.getByRole('button', { name: 'Write answer' });
	await expect(write).toBeDisabled();
	await expect(write).toHaveAccessibleDescription(
		'Add notes first. Without them, the AI could only invent something.'
	);
	await notes(page).fill('I rewrote our date parser.');
	await expect(write).toBeEnabled();
});

test('lists a number that is in neither the profile nor the notes', async ({ page, seed }) => {
	await seed({ cvDetails: true, records: [withQuestions([answered])] });
	await page.goto(path);
	const check = page.getByRole('region', { name: 'Numbers to check' });
	await expect(check.getByRole('listitem')).toHaveCount(1);
	await expect(check.getByRole('listitem')).toContainText('37');
	await expect(check).toContainText('or your notes for this answer');
	await notes(page).fill(`${answered.details} Returns: minus 37 percent.`);
	await expect(check).toHaveCount(0);
});

test('without a profile it leads there, and keeps what is written', async ({ page, seed }) => {
	await seed({ profile: false, records: [withQuestions([answered], { pasted: 'Why us?' })] });
	await page.goto(path);
	await expect(
		page.getByText('You need a profile before a question can be answered.')
	).toBeVisible();
	await expect(page.getByRole('link', { name: 'Create your profile' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Read the questions' })).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Write again' })).toBeDisabled();
	await expect(answerField(page)).toHaveValue(answered.answer!.current);
});

test('a failed and a cancelled run keep every text', async ({ page, seed, answer }) => {
	await seed({ records: [withQuestions([answered])] });
	await page.goto(path);
	await paste(page).fill('[[fake:rate-limited]] Why us?');
	await page.getByRole('button', { name: 'Read the questions' }).click();
	const limit = page.getByText("Your subscription's usage limit is reached.");
	await expect(limit).toBeVisible();
	await expect(paste(page)).toHaveValue('[[fake:rate-limited]] Why us?');
	expect((await stored(page))?.running).toBe(false);

	await answer('answer', { ok: false, code: 'timeout' }, { hold: true });
	await page.getByRole('button', { name: 'Write again' }).click();
	await expect(limit).toHaveCount(0);
	await expect(answerField(page)).toBeDisabled();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.getByText('Cancelled. Your text is still here.')).toBeVisible();
	await expect(answerField(page)).toHaveValue(answered.answer!.current);
	expect(await stored(page)).toMatchObject({ running: false, list: [answered] });
});

test('leaving during a run says so on return, and keeps every text', async ({
	page,
	seed,
	answer
}) => {
	await seed({ records: [withQuestions([answered])] });
	await page.goto(path);
	await answer('answer', { ok: true, data: { answer: 'Too late' } }, { hold: true });
	await page.getByRole('button', { name: 'Write again' }).click();
	await expect.poll(async () => (await stored(page))?.running).toBe(true);
	const views = page.getByRole('navigation', { name: 'Views of this application' });
	await views.getByRole('link', { name: 'Analysis' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nordlicht Software GmbH');
	await views.getByRole('link', { name: 'Questions' }).click();
	await expect(page.getByText('The last run did not finish.')).toBeVisible();
	await expect(answerField(page)).toHaveValue(answered.answer!.current);
});

test('typing for another question goes on while an answer is written', async ({
	page,
	seed,
	answer
}) => {
	await seed({ records: [withQuestions()] });
	await page.goto(path);
	const release = await answer('answer', { ok: true, data: { answer: 'Written' } }, { hold: true });
	await page.getByRole('button', { name: 'Write answer' }).click();
	await expect(page.getByText('Writing…', { exact: true }).last()).toBeVisible();
	await page.getByRole('button', { name: 'Answer question 2' }).click();
	const other = page.getByRole('article', { name: 'Question 2' }).getByLabel('Your notes');
	await other.focus();
	await page.keyboard.type('One ');
	await expect(page.getByText('Another run has to finish first.').first()).toBeVisible();
	await release();
	await expect(status(page)).toHaveText(/^Answer ready/);
	await expect(other).toBeFocused();
	await page.keyboard.type('two');
	await expect(other).toHaveValue('One two');
	await expect.poll(async () => (await stored(page))?.list[1].details).toBe('One two');
	expect((await stored(page))?.list[0].answer?.current).toBe('Written');
});

test('a full disk is reported, and the written answer stays on the page', async ({
	page,
	seed,
	answer
}) => {
	await seed({ records: [withQuestions([first])] });
	await page.goto(path);
	const release = await answer('answer', { ok: true, data: { answer: 'Written' } }, { hold: true });
	await page.getByRole('button', { name: 'Write answer' }).click();
	await expect.poll(async () => (await stored(page))?.running).toBe(true);
	const freeStorage = await fillStorage(page);
	await release();
	await expect(answerField(page)).toHaveValue('Written');
	await expect(page.getByRole('button', { name: 'Write again' })).toBeEnabled();
	const unsaved = page.getByText('Your text is not saved. Copy it before you leave this page.');
	await answerField(page).focus();
	await page.keyboard.type('!');
	await expect(unsaved).toHaveCount(1);
	await freeStorage();
	await page.keyboard.type('!');
	await expect(unsaved).toHaveCount(0);
});

test('removing asks only when something would be lost, and keeps the keyboard on the page', async ({
	page,
	seed
}) => {
	await seed({ records: [withQuestions([answered, second])] });
	await page.goto(path);
	await page.getByRole('button', { name: 'Remove question 2' }).click();
	await expect(status(page)).toHaveText('Question removed.');
	await expect(page.getByRole('heading', { name: 'Question 1' })).toBeFocused();

	const remove = page.getByRole('button', { name: 'Remove question 1' });
	await remove.focus();
	await page.keyboard.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Remove question 1?' });
	await expect(dialog).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(remove).toBeFocused();
	await page.keyboard.press('Enter');
	await dialog.getByRole('button', { name: 'Remove question 1' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	expect((await stored(page))?.list).toEqual([]);
});

test('a question removed in another tab does not come back', async ({
	page,
	context,
	seed,
	answer
}) => {
	await seed({ records: [withQuestions([first, second])] });
	await page.goto(path);
	const release = await answer('answer', { ok: true, data: { answer: 'Written' } }, { hold: true });
	await page.getByRole('button', { name: 'Write answer' }).click();
	await expect.poll(async () => (await stored(page))?.running).toBe(true);
	const tab = await context.newPage();
	await tab.goto(`${APP}${path}`);
	await tab.getByRole('button', { name: 'Remove question 1' }).click();
	await expect(status(tab)).toHaveText('Question removed.');
	await tab.close();
	await release();
	await expect(status(page)).toHaveText('This question was removed in another tab.');
	await expect(page.getByRole('article')).toHaveCount(1);
	expect(await stored(page)).toEqual({ pasted: '', list: [second], running: false });
});

test('shows markup as text, and an application without questions or a wrong address', async ({
	page,
	seed,
	answer
}) => {
	await seed({ records: [record] });
	await page.goto(path);
	const hostile = '<img src=x onerror="document.title=1"><b>Why?</b>';
	await answer('questions', {
		ok: true,
		data: {
			shared: hostile,
			questions: [
				{ ...questionsFound.questions[0], text: hostile, limit: hostile, experience: hostile }
			]
		}
	});
	await paste(page).fill(form);
	await page.getByRole('button', { name: 'Read the questions' }).click();
	await expect(page.getByText(hostile, { exact: true }).first()).toBeVisible();
	await expect(page.locator('main img, main b')).toHaveCount(0);
	await page.goto('#/records/0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0099/questions');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Application not found');
});

test('works with the keyboard alone', async ({ page, seed }) => {
	await seed({ cvDetails: true, records: [record] });
	await page.goto(path);
	await paste(page).focus();
	await page.keyboard.type('Why us?');
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Read the questions' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { name: 'Question 1' })).toBeFocused();
	await page.keyboard.press('Tab');
	const toggle = page.getByRole('button', { name: 'Answer question 1' });
	await expect(toggle).toBeFocused();
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await expect(toggle).toHaveAccessibleDescription(first.text);
	await page.keyboard.press('Space');
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(notes(page)).toHaveCount(0);
	await page.keyboard.press('Space');
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Remove question 1' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(notes(page)).toBeFocused();
	await page.keyboard.type('A pop-up.');
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Write answer' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(answerField(page)).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Copy answer' })).toBeFocused();
});

test('fits narrow screens, also with long words', async ({ page, seed, inspect }) => {
	const long = 'x'.repeat(300);
	await seed({
		cvDetails: true,
		records: [withQuestions([{ ...answered, text: long, shared: long }, second, third])]
	});
	for (const width of [320, 360]) {
		await page.setViewportSize({ width, height: 740 });
		for (const address of [path, `#/records/${record.id}`]) {
			await page.goto(address);
			await page.getByRole('heading', { level: 1 }).waitFor();
			await noOverflow(page);
			const views = page.getByRole('navigation', { name: 'Views of this application' });
			expect((await views.boundingBox())!.height, `${width}`).toBeLessThan(50);
		}
	}
	await seed({ cvDetails: true, records: [withQuestions([answered, second, third])] });
	await page.goto(path);
	await expect(answerField(page)).toBeVisible();
	await inspect('questions-phone');
});

test('visual and axe: empty, a list, and an answer', async ({ page, seed, inspect }) => {
	await page.clock.setFixedTime('2026-12-21T10:00:00Z');
	await seed({ cvDetails: true, records: [record] });
	await page.goto(path);
	await expect(paste(page)).toBeVisible();
	await inspect('questions-empty');
	await seed({ cvDetails: true, records: [withQuestions()] });
	await page.goto(path);
	await expect(notes(page)).toBeVisible();
	await inspect('questions-list');
	await seed({ cvDetails: true, records: [withQuestions([answered, second, third])] });
	await page.goto(path);
	await expect(page.getByRole('region', { name: 'Numbers to check' })).toBeVisible();
	await inspect('questions-answer');
});
