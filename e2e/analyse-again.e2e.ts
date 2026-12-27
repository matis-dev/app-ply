import type { Analysis, ApplicationRecord, Research } from '../src/lib/schemas';
import { analysis, research } from '../tests/samples';
import { APP, expect, fillStorage, readRecord, record, test, withDocuments } from './fixtures';

const NOVEMBER = '2026-11-15T10:00:00.000Z';
const NOTES_LABEL = 'Names, calls, and interview details';
const OUTDATED = 'Your profile has changed since this analysis.';
const INTERRUPTED = 'The last run did not finish. This analysis is unchanged.';
const CANCELLED = 'Cancelled. The analysis is unchanged.';

const older = (change: Partial<ApplicationRecord> = {}): ApplicationRecord => ({
	...record,
	createdAt: NOVEMBER,
	...change
});

const other: ApplicationRecord = {
	...record,
	id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
	createdAt: '2026-12-10T10:00:00.000Z',
	analysis: { ...record.analysis, company: { name: 'Hafen Labs', summary: 'A small studio.' } }
};

const updatedAnalysis: Analysis = {
	...analysis,
	verdict: {
		recommendation: 'consider',
		note: 'Updated verdict after the profile changed.'
	}
};

const updatedResearch: Research = {
	findings: [
		{
			text: 'Nordlicht launched a new clinic platform in December 2026.',
			url: 'https://news.example/nordlicht-platform'
		}
	]
};

test('shows the outdated notice with matching document warnings, and no notice when up to date', async ({
	page,
	seed
}) => {
	const cases = [
		{ name: 'none', item: older(), text: OUTDATED },
		{
			name: 'letter',
			item: { ...withDocuments({ cv: {} }), createdAt: NOVEMBER },
			text: `${OUTDATED} Your letter may be based on an older analysis or profile.`
		},
		{
			name: 'cv',
			item: { ...withDocuments({ letter: {} }), createdAt: NOVEMBER },
			text: `${OUTDATED} Your CV may be based on an older analysis or profile.`
		},
		{
			name: 'both',
			item: { ...withDocuments(), createdAt: NOVEMBER },
			text: `${OUTDATED} Your letter and CV may be based on an older analysis or profile.`
		}
	];

	for (const { item, text } of cases) {
		await seed({ records: [item] });
		await page.goto(`#/records/${item.id}`);
		await expect(page.getByText(text, { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Analyse again' })).toBeEnabled();
	}

	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByText(OUTDATED)).toHaveCount(0);
	const again = page.getByRole('button', { name: 'Analyse again' });
	await expect(again).toBeEnabled();
	await expect(again).toHaveAccessibleDescription(
		'Two AI runs, with the saved posting and your current profile. Your letter and CV stay as they are.'
	);
});

test('keyboard run replaces only the analysis, keeps list order and focus, and undo restores the prior analysis', async ({
	page,
	seed,
	answer
}) => {
	await page.clock.setFixedTime('2026-12-27T12:00:00Z');
	const applied: ApplicationRecord = {
		...withDocuments(),
		createdAt: NOVEMBER,
		status: 'applied',
		appliedAt: '2026-12-15',
		followUpOn: '2027-01-05',
		outcomes: [{ type: 'interview', date: '2026-12-18' }],
		notes: 'Spoke with Anna on Tuesday.'
	};
	await seed({
		records: [other, applied],
		sent: [
			{
				id: applied.id,
				files: [
					{
						type: 'letter',
						name: 'Alex_Cover-letter_Nordlicht.pdf',
						bytes: Buffer.from('%PDF-1.4\n')
					}
				]
			}
		]
	});
	await page.goto(`#/records/${applied.id}`);

	const before = await readRecord(page, applied.id);
	expect(before).toBeDefined();

	await answer('research', { ok: true, data: updatedResearch });
	await answer('analyse', { ok: true, data: updatedAnalysis });

	const again = page.getByRole('button', { name: 'Analyse again' });
	await again.focus();
	await page.keyboard.press('Enter');

	await expect(page.getByRole('status')).toHaveText('The new analysis is saved.');
	await expect(page.getByText(updatedAnalysis.verdict.note)).toBeVisible();
	await expect(page.getByText(updatedResearch.findings[0].text)).toBeVisible();
	await expect(page.locator('aside time', { hasText: 'Dec 27, 2026' })).toBeVisible();
	await expect(page.getByText(OUTDATED)).toHaveCount(0);
	await expect(again).toBeFocused();

	// List order stays on createdAt: Hafen Labs (Dec 10) remains above Nordlicht (Nov 15).
	const navLinks = page.getByRole('navigation', { name: 'Applications' }).getByRole('link');
	await expect(navLinks.nth(0)).toContainText('Hafen Labs');
	await expect(navLinks.nth(1)).toContainText('Nordlicht Software GmbH');

	// Kept files, outcomes, follow-up, notes, and documents all stay untouched.
	await expect(page.getByRole('button', { name: 'Download Cover letter' })).toBeVisible();
	await expect(page.getByLabel(NOTES_LABEL)).toHaveValue('Spoke with Anna on Tuesday.');

	const after = await readRecord(page, applied.id);
	expect(after).toBeDefined();
	const nonAnalysis = (item: ApplicationRecord) => ({
		id: item.id,
		createdAt: item.createdAt,
		status: item.status,
		appliedAt: item.appliedAt,
		followUpOn: item.followUpOn,
		outcomes: item.outcomes,
		url: item.url,
		postingText: item.postingText,
		documents: item.documents,
		notes: item.notes
	});
	expect(nonAnalysis(after!)).toEqual(nonAnalysis(before!));
	expect(after!.analysis).toEqual(updatedAnalysis);
	expect(after!.research).toEqual(updatedResearch);
	expect(after!.analysedAt).toBe('2026-12-27T12:00:00.000Z');
	expect(after!.analysing).toBeUndefined();
	expect(after!.previousAnalysis).toEqual({
		analysis: before!.analysis,
		research: before!.research
	});

	// Undo with keyboard brings back analysis, findings, and date, also after reload.
	const restore = page.getByRole('button', { name: 'Bring back the analysis from Nov 15, 2026' });
	await expect(restore).toBeVisible();
	await page.keyboard.press('Tab');
	await expect(restore).toBeFocused();
	await page.keyboard.press('Enter');

	await expect(page.getByRole('status')).toHaveText('The version before is back.');
	await expect(page.getByText(record.analysis.verdict.note)).toBeVisible();
	await expect(page.getByText(research.findings[0].text)).toBeVisible();
	await expect(page.locator('aside time', { hasText: 'Nov 15, 2026' })).toBeVisible();
	await expect(restore).toHaveCount(0);
	await expect(again).toBeFocused();

	await page.reload();
	await expect(page.getByText(record.analysis.verdict.note)).toBeVisible();
	await expect(page.getByText(research.findings[0].text)).toBeVisible();
	await expect(page.locator('aside time', { hasText: 'Nov 15, 2026' })).toBeVisible();
	await expect(restore).toHaveCount(0);
	expect(await readRecord(page, applied.id)).toEqual(before);
});

test('shows posting-only with no old findings when lookup fails or is turned off', async ({
	page,
	seed,
	answer
}) => {
	await page.clock.setFixedTime('2026-12-27T12:00:00Z');
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);

	await answer('research', { ok: false, code: 'timeout' });
	await answer('analyse', { ok: true, data: updatedAnalysis });
	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.getByRole('status')).toHaveText('The new analysis is saved.');
	await expect(page.getByText('Based on the posting only.')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Found on the web' })).toHaveCount(0);
	await expect(page.getByText(research.findings[0].text)).toHaveCount(0);

	// Restore brings back the old findings.
	await page.getByRole('button', { name: 'Bring back the analysis from Dec 1, 2026' }).click();
	await expect(page.getByText(research.findings[0].text)).toBeVisible();

	// Turn off lookup on New posting, then analyse again: research is never started.
	await page.getByRole('link', { name: 'New posting' }).click();
	await page.getByRole('checkbox', { name: 'Look up the company on the web' }).uncheck();
	await page.goto(`#/records/${record.id}`);
	await expect(page.getByRole('button', { name: 'Analyse again' })).toHaveAccessibleDescription(
		'One AI run, with the saved posting and your current profile. The company lookup is turned off. Your letter and CV stay as they are.'
	);
	await answer('analyse', { ok: true, data: updatedAnalysis });
	await answer('research', { ok: true, data: updatedResearch }, { hold: true });
	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.getByRole('status')).toHaveText('The new analysis is saved.');
	await expect(page.getByText('Based on the posting only.')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Found on the web' })).toHaveCount(0);
});

test('cancelling in each phase by keyboard and AI errors leave the stored analysis unchanged', async ({
	page,
	seed,
	answer
}) => {
	const hanging = { ...record, postingText: '[[fake:hang]]' };
	await seed({ records: [hanging] });
	await page.goto(`#/records/${hanging.id}`);

	const again = page.getByRole('button', { name: 'Analyse again' });
	const cancel = page.getByRole('button', { name: 'Cancel' });

	// Cancel during search.
	await again.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('status')).toHaveText('Looking up the company…');
	await cancel.focus();
	await page.keyboard.press('Enter');
	await expect(page.locator('main').getByText(CANCELLED)).toBeVisible();
	await expect(page.getByRole('status')).toHaveText(CANCELLED);
	await expect(page.locator('.problem')).toHaveCount(0);
	await expect(again).toBeFocused();
	expect(await readRecord(page, hanging.id)).toEqual(hanging);

	// Cancel during analysis.
	await answer('research', { ok: true, data: research });
	await again.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('status')).toHaveText('Analysing the posting…');
	await cancel.focus();
	await page.keyboard.press('Enter');
	await expect(page.locator('main').getByText(CANCELLED)).toBeVisible();
	await expect(page.getByRole('status')).toHaveText(CANCELLED);
	await expect(page.locator('.problem')).toHaveCount(0);
	await expect(again).toBeFocused();
	expect(await readRecord(page, hanging.id)).toEqual(hanging);

	// AI error leaves stored analysis unchanged and announces through status.
	await answer('analyse', { ok: false, code: 'rate-limited' });
	await again.click();
	await expect(page.locator('.problem')).toContainText('usage limit');
	await expect(page.getByRole('status')).toContainText('usage limit');
	expect(await readRecord(page, hanging.id)).toEqual(hanging);
});

test('storage full before the run starts nothing; storage full after it keeps the old analysis', async ({
	page,
	seed,
	answer
}) => {
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);

	await page.evaluate(() => {
		const connect = chrome.runtime.connectNative.bind(chrome.runtime);
		const counter = { runs: 0 };
		Object.assign(globalThis, { __helperCalls: counter });
		chrome.runtime.connectNative = (name) => {
			counter.runs++;
			return connect(name);
		};
	});

	const freeBefore = await fillStorage(page);
	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.locator('.problem')).toContainText('could not save');
	await expect(page.getByRole('status')).toContainText('could not save');
	const runsBefore = await page.evaluate(
		() => (globalThis as unknown as { __helperCalls: { runs: number } }).__helperCalls.runs
	);
	expect(runsBefore).toBe(0);
	await freeBefore();

	await answer('research', { ok: true, data: updatedResearch });
	const release = await answer('analyse', { ok: true, data: updatedAnalysis }, { hold: true });
	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.getByRole('status')).toHaveText('Analysing the posting…');

	const freeAfter = await fillStorage(page);
	await release();
	await expect(page.locator('.problem')).toContainText('could not save');
	await freeAfter();

	const stored = await readRecord(page, record.id);
	expect(stored?.analysis).toEqual(record.analysis);
	expect(stored?.research).toEqual(record.research);
});

test('interrupted run on reload, opening the letter, or switching application marks only the first', async ({
	page,
	seed
}) => {
	const hanging = { ...record, postingText: '[[fake:hang]]' };
	await seed({ cvDetails: true, records: [other, hanging] });
	await page.goto(`#/records/${hanging.id}`);

	const again = page.getByRole('button', { name: 'Analyse again' });
	const cancel = page.getByRole('button', { name: 'Cancel' });

	// Reload mid-run.
	await again.click();
	await expect(cancel).toBeVisible();
	await page.reload();
	await expect(page.getByText(INTERRUPTED)).toBeVisible();
	expect((await readRecord(page, hanging.id))?.analysis).toEqual(hanging.analysis);

	// Open letter mid-run, then come back to analysis.
	await again.click();
	await expect(cancel).toBeVisible();
	const views = page.getByRole('navigation', { name: 'Views of this application' });
	await views.getByRole('link', { name: 'Letter' }).click();
	await expect(page.getByRole('heading', { name: /Cover letter/ })).toBeVisible();
	await views.getByRole('link', { name: 'Analysis' }).click();
	await expect(page.getByText(INTERRUPTED)).toBeVisible();

	// Switch to another application mid-run: second shows nothing, first shows interrupted.
	await again.click();
	await expect(cancel).toBeVisible();
	await page.getByRole('link', { name: 'Hafen Labs' }).click();
	await expect(page.getByRole('heading', { name: 'Hafen Labs' })).toBeVisible();
	await expect(page.getByText(INTERRUPTED)).toHaveCount(0);

	await page.getByRole('link', { name: 'Nordlicht Software GmbH' }).click();
	await expect(page.getByText(INTERRUPTED)).toBeVisible();
});

test('failing while typing a note keeps focus and text, with one alert region', async ({
	page,
	seed,
	answer
}) => {
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);

	await answer('research', { ok: true, data: research });
	const release = await answer('analyse', { ok: false, code: 'rate-limited' }, { hold: true });

	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.getByRole('status')).toHaveText('Analysing the posting…');

	const field = page.getByLabel(NOTES_LABEL);
	await field.focus();
	await page.keyboard.type('Interview with Anna');

	await release();
	await expect(page.locator('.problem')).toContainText('usage limit');
	await expect(page.getByRole('alert')).toHaveCount(1);
	await expect(page.getByRole('alert')).toHaveText('');
	await expect(field).toBeFocused();
	await page.keyboard.type(' at 10:00');
	await expect(field).toHaveValue('Interview with Anna at 10:00');
});

test('reads a profile saved in a second tab after the page opened', async ({
	page,
	context,
	seed
}) => {
	const marker = 'SECOND_TAB_PROFILE_8821';
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);

	await page.evaluate(() => {
		const sent: { task: string; raw: string }[] = [];
		(globalThis as Record<string, unknown>).__sentMessages = sent;
		const connect = chrome.runtime.connectNative.bind(chrome.runtime);
		chrome.runtime.connectNative = (name) => {
			const port = connect(name);
			const post = port.postMessage.bind(port);
			return {
				onMessage: port.onMessage,
				onDisconnect: port.onDisconnect,
				disconnect: () => port.disconnect(),
				postMessage: (message: { task?: string }) => {
					sent.push({ task: String(message?.task ?? ''), raw: JSON.stringify(message) });
					post(message);
				}
			} as unknown as chrome.runtime.Port;
		};
	});

	const tab = await context.newPage();
	await tab.goto(`${APP}#/profile/text`);
	await tab.getByRole('textbox', { name: 'Profile text' }).fill(`## Skills\nTypeScript, ${marker}`);
	await tab.getByRole('button', { name: 'Save profile' }).click();
	await expect(tab.getByRole('status')).toHaveText('Profile saved.');
	await tab.close();

	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.getByRole('status')).toHaveText('The new analysis is saved.');

	const messages = await page.evaluate(
		() =>
			(globalThis as unknown as { __sentMessages: { task: string; raw: string }[] }).__sentMessages
	);
	const analyseMessage = messages.find(({ task }) => task === 'analyse');
	expect(analyseMessage?.raw).toContain(marker);
});

test('shows Application not found when deleted in a second tab mid-run', async ({
	page,
	context,
	seed,
	answer
}) => {
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);

	await answer('research', { ok: true, data: research });
	const release = await answer('analyse', { ok: true, data: updatedAnalysis }, { hold: true });

	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.getByRole('status')).toHaveText('Analysing the posting…');

	const tab = await context.newPage();
	await tab.goto(`${APP}#/records/${record.id}`);
	await tab.getByRole('button', { name: 'Delete application' }).click();
	await tab.getByRole('dialog').getByRole('button', { name: 'Delete application' }).click();
	await expect(tab.getByRole('status')).toHaveText('Application deleted.');
	await tab.close();

	await release();
	await expect(page.getByRole('heading', { name: 'Application not found' })).toBeVisible();
});

test('without a profile, disables the button with reason and link', async ({ page, seed }) => {
	await seed({ profile: false, records: [record] });
	await page.goto(`#/records/${record.id}`);

	const again = page.getByRole('button', { name: 'Analyse again' });
	await expect(again).toBeDisabled();
	await expect(again).toHaveAccessibleDescription(
		'You need a profile before you can analyse a posting.'
	);
	await page.getByRole('link', { name: 'Create your profile' }).click();
	await expect(page).toHaveURL('#/profile/text');
});

test('sends neither profile nor notes to the search, and renders markup in the new analysis as text', async ({
	page,
	seed,
	answer
}) => {
	const noteMarker = 'PRIVATE_NOTE_MARKER_77412';
	const xss = '<img src=x onerror="document.title=\'pwned\'">';
	await seed({ records: [{ ...record, notes: noteMarker }] });
	await page.goto(`#/records/${record.id}`);

	const hostileAnalysis: Analysis = {
		...analysis,
		company: { name: 'Nordlicht Software GmbH', summary: xss },
		verdict: { recommendation: 'consider', note: `Verdict: ${xss}` }
	};
	const hostileResearch: Research = {
		findings: [{ text: `Web: ${xss}`, url: 'https://news.example/safe' }]
	};

	await answer('research', { ok: true, data: hostileResearch });
	await answer('analyse', { ok: true, data: hostileAnalysis });

	// Wrap after `answer` so we record every outgoing message before `answer` replies.
	await page.evaluate(() => {
		const sent: { task: string; raw: string }[] = [];
		(globalThis as Record<string, unknown>).__sentMessages = sent;
		const connect = chrome.runtime.connectNative.bind(chrome.runtime);
		chrome.runtime.connectNative = (name) => {
			const port = connect(name);
			const post = port.postMessage.bind(port);
			return {
				onMessage: port.onMessage,
				onDisconnect: port.onDisconnect,
				disconnect: () => port.disconnect(),
				postMessage: (message: { task?: string }) => {
					sent.push({ task: String(message?.task ?? ''), raw: JSON.stringify(message) });
					post(message);
				}
			} as unknown as chrome.runtime.Port;
		};
	});

	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.getByRole('status')).toHaveText('The new analysis is saved.');

	const messages = await page.evaluate(
		() =>
			(globalThis as unknown as { __sentMessages: { task: string; raw: string }[] }).__sentMessages
	);
	const searchMsg = messages.find(({ task }) => task === 'research');
	const analyseMsg = messages.find(({ task }) => task === 'analyse');
	expect(searchMsg).toBeDefined();
	expect(analyseMsg).toBeDefined();
	expect(searchMsg!.raw).not.toContain('TypeScript, React');
	expect(searchMsg!.raw).not.toContain(noteMarker);
	expect(analyseMsg!.raw).not.toContain(noteMarker);

	await expect(page.getByText(`Verdict: ${xss}`, { exact: true })).toBeVisible();
	await expect(page.getByText(`Web: ${xss}`)).toBeVisible();
	await expect(page.locator('article img')).toHaveCount(0);
	expect(await page.title()).not.toContain('pwned');
});

test('fits a 360 px screen without sideways scrolling', async ({ page, seed }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	const longRecord: ApplicationRecord = {
		...withDocuments(),
		createdAt: NOVEMBER,
		previousAnalysis: { analysis, research }
	};
	await seed({ records: [longRecord] });
	await page.goto(`#/records/${longRecord.id}`);

	await expect(
		page.getByRole('button', { name: 'Bring back the analysis from Nov 15, 2026' })
	).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('visual and axe: outdated, running, failed, and done', async ({
	page,
	seed,
	answer,
	inspect
}) => {
	await page.clock.setFixedTime('2026-12-27T12:00:00Z');
	const item: ApplicationRecord = { ...withDocuments(), createdAt: NOVEMBER };
	await seed({ records: [item] });
	await page.goto(`#/records/${item.id}`);

	await expect(page.getByText(OUTDATED)).toBeVisible();
	await inspect('records-again-outdated');

	await answer('analyse', { ok: false, code: 'rate-limited' });
	const releaseRunning = await answer(
		'research',
		{ ok: true, data: updatedResearch },
		{ hold: true }
	);
	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.getByRole('status')).toHaveText('Looking up the company…');
	await inspect('records-again-running');

	await releaseRunning();
	await expect(page.locator('.problem')).toContainText('usage limit');
	await inspect('records-again-failed');

	await answer('research', { ok: true, data: updatedResearch });
	await answer('analyse', { ok: true, data: updatedAnalysis });
	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.getByRole('status')).toHaveText('The new analysis is saved.');
	await inspect('records-again-done');
});
