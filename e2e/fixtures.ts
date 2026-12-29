import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import {
	chromium,
	expect,
	test as base,
	type BrowserContext,
	type BrowserContextOptions,
	type Page
} from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { EXTENSION_ID } from '../src/extension/manifest';
import { install } from '../src/helper/install';
import type {
	ApplicationRecord,
	Company,
	Criteria,
	CvFacts,
	Documents,
	JobList
} from '../src/lib/schemas';
import type { Result } from '../src/lib/errors';
import type { TaskName } from '../src/lib/server/tasks';
import { fullCv, fullLetter } from '../tests/long';
import {
	facts,
	gemini,
	greyPhoto,
	jobs,
	letterText,
	received,
	record,
	settings
} from '../tests/samples';
import { DIST } from './build';

/** The tool's address. A page is named by what follows, such as `#/records`. */
export const APP = `chrome-extension://${EXTENSION_ID}/index.html`;

const { name, title, contact } = facts;
export const sampleDocuments: Documents = {
	type: 'letter',
	language: 'de',
	template: 'styled',
	photo: { letter: true, cv: false },
	letter: {
		de: { current: { name, title, contact, ...letterText }, request: '' },
		en: { current: { ...fullLetter, greeting: 'Dear Nordlicht team,' }, request: '' }
	},
	cv: { en: { current: fullCv, request: '' } },
	length: 'one',
	running: false
};
export const withDocuments = (change: Partial<Documents> = {}): ApplicationRecord => ({
	...record,
	documents: { ...sampleDocuments, ...change }
});

export async function downloadFrom(page: Page, button: string) {
	const waiting = page.waitForEvent('download');
	await page.getByRole('button', { name: button, exact: true }).click();
	const file = await waiting;
	return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

export async function pagesOf(bytes: Buffer) {
	const task = getDocument({ data: new Uint8Array(bytes) });
	const pdf = await task.promise;
	const pages = [];
	for (let number = 1; number <= pdf.numPages; number++) {
		const { items } = await (await pdf.getPage(number)).getTextContent();
		pages.push(
			items.flatMap((item) =>
				'str' in item
					? [
							{
								str: item.str,
								// Coordinates on a second document can differ by ~1e-13 pt from rounding.
								transform: item.transform.map((value: number) => Math.round(value * 1e4) / 1e4)
							}
						]
					: []
			)
		);
	}
	await task.destroy();
	return pages;
}

type Browser = {
	context: BrowserContext;
	/** The stand-in AI tools and browser come first on the helper's path: no test reaches a real AI. */
	installHelper: () => void;
	close: () => Promise<void>;
};

/** A new browser with the extension in it and nothing saved. */
async function launch(
	options: BrowserContextOptions,
	withHelper = true,
	scrollbars = false
): Promise<Browser> {
	const profile = mkdtempSync(join(tmpdir(), 'app-ply-e2e-'));
	// Each browser gets its own helper, so that tests running side by side do not share one.
	const places = { hosts: join(profile, 'NativeMessagingHosts'), helper: join(profile, 'helper') };
	cpSync(join(DIST, 'helper'), places.helper, { recursive: true });
	const path = `${import.meta.dirname}/bin:${process.env.PATH}`;
	const installHelper = () => void install(places, process.execPath, path);
	if (withHelper) installHelper();
	const extension = join(DIST, 'extension');
	const context = await chromium.launchPersistentContext(profile, {
		...options,
		channel: 'chromium',
		baseURL: APP,
		// Test browsers hide scrollbars, so they take no room. A real window's do.
		ignoreDefaultArgs: scrollbars ? ['--hide-scrollbars'] : [],
		args: [
			'--enable-unsafe-extension-debugging',
			`--disable-extensions-except=${extension}`,
			`--load-extension=${extension}`
		]
	});
	return {
		context,
		installHelper,
		close: async () => {
			await context.close();
			rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
		}
	};
}

/** Makes every `goto` a full page load, although only the part after the # changes. */
function alwaysLoad(page: Page) {
	const goto = page.goto.bind(page);
	page.goto = async (url, options) => {
		await goto('about:blank');
		return goto(url, options);
	};
	return page;
}

/** Lets one task fail or succeed in a way that the stand-in tools cannot play. */
async function answer(page: Page, task: TaskName, result: Result<unknown>, { hold = false } = {}) {
	const part = Buffer.from(JSON.stringify(result)).toString('base64');
	const key = `__release_${crypto.randomUUID()}`;
	const replace = ({
		task,
		part,
		hold,
		key
	}: {
		task: string;
		part: string;
		hold: boolean;
		key: string;
	}) => {
		const connect = chrome.runtime.connectNative.bind(chrome.runtime);
		const pending: (() => void)[] = [];
		let released = !hold;
		if (hold) {
			(globalThis as Record<string, unknown>)[key] = async () => {
				// The page saves before it asks. Released too early, the stand-in would answer instead.
				while (!pending.length) await new Promise((resolve) => setTimeout(resolve, 10));
				released = true;
				chrome.runtime.connectNative = connect;
				pending.splice(0).forEach((send) => send());
			};
		}
		chrome.runtime.connectNative = (name) => {
			const port = connect(name);
			const listeners: ((message: unknown) => void)[] = [];
			const post = port.postMessage.bind(port);
			port.onMessage.addListener((message) => listeners.forEach((listener) => listener(message)));
			return {
				onMessage: {
					addListener: (listener: (message: unknown) => void) => listeners.push(listener)
				},
				onDisconnect: port.onDisconnect,
				disconnect: () => port.disconnect(),
				postMessage: (message: { task: string }) => {
					if (message.task !== task) return post(message);
					const send = () => listeners.forEach((listener) => listener({ part, last: true }));
					if (released) send();
					else pending.push(send);
				}
			} as unknown as chrome.runtime.Port;
		};
	};
	await page.evaluate(replace, { task, part, hold, key });
	return async () => {
		await page.evaluate(async (k) => {
			const store = globalThis as Record<string, unknown>;
			if (typeof store[k] === 'function') await (store[k] as () => Promise<void>)();
			delete store[k];
			await new Promise((resolve) => setTimeout(resolve, 0));
		}, key);
	};
}

type Seed = {
	settings?: boolean | 'gemini';
	profile?: boolean;
	/** True stands for the sample CV. */
	cvDetails?: boolean | CvFacts;
	photo?: boolean;
	certificates?: { id: string; name: string; pdf: Buffer }[];
	sent?: {
		id: string;
		savedAt?: string;
		files: { type: 'letter' | 'cv'; name: string; bytes: Buffer }[];
	}[];
	records?: ApplicationRecord[];
	draft?: { url: string; text: string; running: boolean };
	jobCriteria?: Criteria;
	jobList?: JobList;
	companies?: Company[];
};

/** Fills IndexedDB the way a returning user would find it. */
async function seed(
	page: Page,
	{
		settings: ready = true,
		profile = true,
		cvDetails,
		photo,
		certificates = [],
		sent = [],
		records,
		draft,
		jobCriteria,
		jobList,
		companies
	}: Seed
) {
	await page.goto('#/setup');
	await page.getByRole('heading', { level: 1 }).waitFor();
	await page.evaluate(
		async (data) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open('apply', 1);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(new Error('open failed'));
			});
			const write = db.transaction(['settings', 'profile', 'drafts', 'records'], 'readwrite');
			if (data.settings) write.objectStore('settings').put(data.settings, 'current');
			if (data.profile) write.objectStore('profile').put(data.profile, 'current');
			if (data.cvDetails) write.objectStore('profile').put(data.cvDetails, 'cv');
			if (data.photo) write.objectStore('profile').put(data.photo, 'photo');
			const files = data.certificates.map(({ id, name, pages, base64 }) => {
				const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
				write.objectStore('profile').put(bytes, `certificate-${id}`);
				return { id, name, pages, size: bytes.length };
			});
			if (files.length) write.objectStore('profile').put(files, 'certificates');
			for (const entry of data.sent) {
				write.objectStore('profile').put(
					{
						savedAt: entry.savedAt,
						files: entry.files.map(({ type, name, base64 }) => ({
							type,
							name,
							bytes: Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
						}))
					},
					`sent-${entry.id}`
				);
			}
			if (data.draft) write.objectStore('drafts').put(data.draft, 'current');
			if (data.jobCriteria) write.objectStore('settings').put(data.jobCriteria, 'jobCriteria');
			if (data.jobList) write.objectStore('drafts').put(data.jobList, 'jobs');
			if (data.companies) write.objectStore('settings').put(data.companies, 'companies');
			for (const row of data.records) write.objectStore('records').put(row);
			await new Promise((resolve) => (write.oncomplete = resolve));
			db.close();
		},
		{
			settings: ready && (ready === 'gemini' ? gemini : settings),
			profile: profile && {
				markdown: '## Skills\nTypeScript, React',
				updatedAt: '2026-12-01T10:00:00.000Z'
			},
			cvDetails: cvDetails && {
				facts: cvDetails === true ? facts : cvDetails,
				updatedAt: '2026-12-02T10:00:00.000Z'
			},
			photo: photo && greyPhoto,
			certificates: await Promise.all(
				certificates.map(async ({ id, name, pdf }) => ({
					...{ id, name, pages: (await pagesOf(pdf)).length },
					base64: pdf.toString('base64')
				}))
			),
			sent: sent.map(({ id, savedAt = '2026-12-21T10:00:00.000Z', files }) => ({
				id,
				savedAt,
				files: files.map(({ type, name, bytes }) => ({
					type,
					name,
					base64: bytes.toString('base64')
				}))
			})),
			records: records ?? [],
			draft,
			jobCriteria,
			jobList,
			companies
		}
	);
}

/** The application as it is stored, or nothing once it is deleted. */
export const readRecord = (page: Page, id: string) =>
	page.evaluate(async (recordId) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('apply', 1);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(new Error('open failed'));
		});
		const row = await new Promise<ApplicationRecord | undefined>((resolve) => {
			const req = db.transaction('records', 'readonly').objectStore('records').get(recordId);
			req.onsuccess = () => resolve(req.result as ApplicationRecord | undefined);
		});
		db.close();
		return row;
	}, id);

/** Makes saving an application fail as on a full disk, until the returned function is called. */
export async function fillStorage(page: Page): Promise<() => Promise<void>> {
	await page.evaluate(() => {
		const put = Reflect.get(IDBObjectStore.prototype, 'put') as (
			this: IDBObjectStore,
			value: unknown,
			key?: IDBValidKey
		) => IDBRequest<IDBValidKey>;
		(globalThis as Record<string, unknown>).__originalPut = put;
		IDBObjectStore.prototype.put = function (value: unknown, key) {
			if (this.name === 'records') throw new DOMException('full', 'QuotaExceededError');
			return put.call(this, value, key);
		};
	});
	return () =>
		page.evaluate(() => {
			IDBObjectStore.prototype.put = (globalThis as Record<string, unknown>)
				.__originalPut as typeof IDBObjectStore.prototype.put;
		});
}

/** Accessibility rules plus a screenshot, for one state in the project's theme. */
async function inspect(page: Page, name: string) {
	// Left where a test last clicked, the pointer may or may not highlight what is under it.
	await page.mouse.move(0, 0);
	await page.evaluate(() => document.fonts.ready);
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
		.analyze();
	expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
	await expect(page).toHaveScreenshot(`${name}.png`, {
		fullPage: true,
		animations: 'disabled',
		stylePath: `${import.meta.dirname}/screenshot.css`
	});
}

type Fixtures = {
	/** False leaves the helper out, as before `pnpm helper:install`. */
	helper: boolean;
	/** True shows scrollbars, for layouts that their width can upset. */
	scrollbars: boolean;
	browserWithTool: Browser;
	seed: (state?: Seed) => Promise<void>;
	inspect: (name: string) => Promise<void>;
	answer: (
		task: TaskName,
		result: Result<unknown>,
		options?: { hold?: boolean }
	) => Promise<() => Promise<void>>;
	/** A second, empty browser. */
	otherPage: Page;
};

export const test = base.extend<Fixtures>({
	helper: [true, { option: true }],
	scrollbars: [false, { option: true }],
	browserWithTool: async ({ colorScheme, viewport, helper, scrollbars }, use) => {
		const browser = await launch({ colorScheme, viewport }, helper, scrollbars);
		await use(browser);
		await browser.close();
	},
	context: async ({ browserWithTool }, use) => use(browserWithTool.context),
	page: async ({ context }, use) => use(alwaysLoad(context.pages()[0])),
	otherPage: async ({ colorScheme, viewport }, use) => {
		const browser = await launch({ colorScheme, viewport });
		await use(alwaysLoad(browser.context.pages()[0]));
		await browser.close();
	},
	seed: async ({ page }, use) => use((state = {}) => seed(page, state)),
	inspect: async ({ page }, use) => use((name) => inspect(page, name)),
	answer: async ({ page }, use) =>
		use((task, result, options) => answer(page, task, result, options))
});
type AnswerFn = (
	task: TaskName,
	result: Result<unknown>,
	options?: { hold?: boolean }
) => Promise<() => Promise<void>>;

const defaultText = 'Wir suchen dich für unser Team in Berlin. Du baust mit uns die Oberfläche.';

/** Opens Find jobs with job board tasks answered and outgoing helper tasks recorded. */
export async function openJobs(
	page: Page,
	answerFn: AnswerFn,
	{
		reply = { ok: true, data: { jobs, missing: [], received, place: 'Berlin', days: 28 } },
		loaded = { ok: true, data: [{ id: jobs[0].id, text: defaultText }] },
		companyReply,
		path = '#/jobs'
	}: {
		reply?: Result<unknown>;
		loaded?: Result<unknown>;
		companyReply?: Result<unknown>;
		path?: string;
	} = {}
) {
	await page.clock.setFixedTime('2026-12-21T09:00:00Z');
	await page.goto(path);
	await page.getByRole('heading', { level: 1 }).waitFor();
	await answerFn('jobs', reply);
	await answerFn('jobTexts', loaded);
	if (companyReply) await answerFn('company', companyReply);
	await page.evaluate(() => {
		const tasks: { task: string; body: unknown }[] = [];
		Object.assign(globalThis, { tasks });
		const connect = chrome.runtime.connectNative.bind(chrome.runtime);
		chrome.runtime.connectNative = (name) => {
			const port = connect(name);
			const send = port.postMessage.bind(port);
			port.postMessage = (message: { task: string; body: unknown }) => {
				tasks.push(message);
				send(message);
			};
			return port;
		};
	});
}

export const sent = (page: Page) =>
	page.evaluate(
		() => (globalThis as unknown as { tasks: { task: string; body: unknown }[] }).tasks
	);

export { answer, expect, record };
