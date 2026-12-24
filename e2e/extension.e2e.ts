import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { BrowserContext } from '@playwright/test';
import { APP, expect, record, test } from './fixtures';

/** Clicks the extension's icon. A click before the background script is ready would be lost. */
async function clickIcon(context: BrowserContext) {
	const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
	await expect.poll(() => worker.evaluate(() => chrome.action.onClicked.hasListeners())).toBe(true);
	const session = await context.browser()!.newBrowserCDPSession();
	const { targetInfos } = await session.send('Target.getTargets', { filter: [{ type: 'tab' }] });
	await session.send(
		'Extensions.triggerAction' as never,
		{
			id: new URL(APP).host,
			targetId: targetInfos[0].targetId
		} as never
	);
	await session.detach();
}
/** Whether the tool's tab is the one in front. */
const isActive = (context: BrowserContext) =>
	context.serviceWorkers()[0].evaluate(async () => {
		const [tool] = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
		return (await chrome.tabs.get(tool.tabId)).active;
	});
const toolTabs = (context: BrowserContext) =>
	context.pages().filter((page) => page.url().startsWith(APP));

test('the icon opens the tool, and later goes back to it', async ({ context }) => {
	await clickIcon(context);
	await expect.poll(() => toolTabs(context).length).toBe(1);
	const [tool] = toolTabs(context);
	await expect(tool.getByRole('heading', { name: 'Set up app-ply' })).toBeVisible();

	expect(tool.url()).toMatch(/#\/setup$/);

	const other = await context.newPage();
	await other.bringToFront();
	await expect.poll(() => isActive(context)).toBe(false);
	await clickIcon(context);
	await expect.poll(() => isActive(context)).toBe(true);
	expect(toolTabs(context)).toHaveLength(1);
});

test('the icon opens Find jobs once the tool is set up', async ({ context, page, seed }) => {
	await seed();
	await page.goto('about:blank');
	await clickIcon(context);
	await expect.poll(() => toolTabs(context).length).toBe(1);
	const [tool] = toolTabs(context);
	await expect(tool.getByRole('heading', { level: 1, name: 'Find jobs' })).toBeVisible();
	expect(tool.url()).toBe(`${APP}#/jobs`);
});

test('a website can neither embed the tool, load its files, nor talk to it', async ({ page }) => {
	const site = createServer((_request, response) => {
		response.setHeader('content-type', 'text/html');
		response.end(`<h1>A job site</h1><iframe src="${APP}"></iframe>`);
	});
	await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
	try {
		await page.goto(`http://127.0.0.1:${(site.address() as AddressInfo).port}/`);
		await expect(page.getByRole('heading', { name: 'A job site' })).toBeVisible();
		await expect(page.frameLocator('iframe').getByText('Set up app-ply')).toHaveCount(0);
		const reached = await page.evaluate(async (app) => {
			const load = (path: string) =>
				fetch(new URL(path, app)).then(
					() => true,
					() => false
				);
			return {
				manifest: await load('manifest.json'),
				icon: await load('icons/16.png'),
				messages: typeof (globalThis as { chrome?: typeof chrome }).chrome?.runtime?.sendMessage
			};
		}, APP);
		expect(reached).toEqual({ manifest: false, icon: false, messages: 'undefined' });
	} finally {
		site.close();
	}
});

test('the pages cannot send anything to another address', async ({ page, seed }) => {
	await seed();
	await page.goto('#/');
	const sent = await page.evaluate(() =>
		fetch('http://127.0.0.1:9/').then(
			() => 'sent',
			() => 'refused'
		)
	);
	expect(sent).toBe('refused');
	const blocked = await page.evaluate(
		() =>
			new Promise<string>((resolve) => {
				document.addEventListener('securitypolicyviolation', (event) =>
					resolve(event.effectiveDirective)
				);
				void fetch('http://127.0.0.1:9/').catch(() => {});
			})
	);
	expect(blocked).toBe('connect-src');
});

test.describe('without the helper', () => {
	test.use({ helper: false });

	test('setup shows the command, and works once the helper is there', async ({
		page,
		inspect,
		browserWithTool
	}) => {
		await page.goto('#/setup');
		await page.getByRole('radio', { name: 'Claude Code' }).check();
		await page.getByRole('button', { name: 'Check connection' }).click();
		const problem = page.locator('.problem');
		await expect(problem).toContainText('pnpm helper:install');
		await expect(problem).toBeFocused();
		await inspect('setup-no-helper');

		await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
		await page.keyboard.press('Tab');
		await expect(page.getByRole('button', { name: 'Copy command' })).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page.getByRole('status')).toHaveText('Copied.');
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('pnpm helper:install');

		browserWithTool.installHelper();
		await page.getByRole('button', { name: 'Check again' }).click();
		await expect(page.getByRole('status')).toHaveText('Claude Code is connected.');
		await expect(page.getByRole('button', { name: 'Next' })).toBeEnabled();
	});
});

test('an outdated helper is named, with the way to update it', async ({ page, seed, answer }) => {
	await seed();
	await page.goto('#/settings');
	await answer('check', { ok: false, code: 'helper-outdated' });
	await page.getByRole('button', { name: 'Check connection' }).click();
	await expect(page.locator('.problem')).toContainText('pnpm build && pnpm helper:install');
});

test('the header reminds of a backup until one is made', async ({ page, seed, inspect }) => {
	await page.clock.setFixedTime('2026-12-21T09:00:00Z');
	await seed({ records: [record] });
	await page.goto(`#/records/${record.id}`);
	const reminder = page.getByRole('button', { name: 'Not backed up' });
	const details = page.getByText('You have changes that are not in a backup.');
	await expect(page.getByRole('button', { name: 'Mark as applied' })).toBeVisible();
	await expect(reminder).toHaveCount(0);
	await page.getByRole('button', { name: 'Mark as applied' }).click();
	await expect(reminder).toBeVisible();
	await expect(details).toBeHidden();

	await reminder.press('Enter');
	await expect(details).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(details).toBeHidden();
	await expect(reminder).toBeFocused();
	await reminder.click();
	await inspect('records-backup-due');

	await page.getByRole('link', { name: 'Download a backup in Settings' }).click();
	await expect(details).toBeHidden();
	const waiting = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download backup' }).click();
	await waiting;
	await expect(page.getByRole('status')).toHaveText('Backup downloaded.');
	await page.getByRole('link', { name: 'Applications' }).click();
	await expect(page.getByRole('heading', { name: 'Applications' })).toBeVisible();
	await expect(reminder).toHaveCount(0);
});

test.describe('with scrollbars that take room', () => {
	test.use({ scrollbars: true });

	test('the open tab touches the sheet at every width while a backup is due', async ({
		page,
		seed
	}) => {
		await seed({ records: [record] });
		await page.goto(`#/records/${record.id}`);
		await page.getByRole('button', { name: 'Mark as applied' }).click();
		await expect(page.getByRole('button', { name: 'Not backed up' })).toBeVisible();
		const apart: number[] = [];
		for (let width = 360; width <= 1280; width += 8) {
			await page.setViewportSize({ width, height: 500 });
			const gap = await page.evaluate(() => {
				const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
				const rows = new Set(
					[...document.querySelectorAll('header nav a')].map(
						(tab) => tab.getBoundingClientRect().top
					)
				);
				// Tabs in a second row would leave the first one hanging in the air.
				return rows.size > 1 ? Infinity : box('main').top - box('header nav').bottom;
			});
			if (Math.abs(gap) > 1) apart.push(width);
		}
		expect(apart).toEqual([]);
	});
});
