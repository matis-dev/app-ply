import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';
import type { ApplicationRecord } from '../src/lib/schemas';
import { record, settings } from '../tests/samples';

type Seed = {
	settings?: boolean;
	profile?: boolean;
	records?: ApplicationRecord[];
	draft?: { url: string; text: string; running: boolean };
};

/** Fills IndexedDB the way a returning user would find it. */
async function seed(page: Page, { settings: ready = true, profile = true, records, draft }: Seed) {
	await page.goto('/setup');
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
			if (data.draft) write.objectStore('drafts').put(data.draft, 'current');
			for (const row of data.records) write.objectStore('records').put(row);
			await new Promise((resolve) => (write.oncomplete = resolve));
			db.close();
		},
		{
			settings: ready && settings,
			profile: profile && {
				markdown: '## Skills\nTypeScript, React',
				updatedAt: '2026-12-01T10:00:00.000Z'
			},
			records: records ?? [],
			draft
		}
	);
}

/** Accessibility rules plus a screenshot, for one state in the project's theme. */
async function inspect(page: Page, name: string) {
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

export const test = base.extend<{
	seed: (state?: Seed) => Promise<void>;
	inspect: (name: string) => Promise<void>;
}>({
	seed: async ({ page }, use) => use((state = {}) => seed(page, state)),
	inspect: async ({ page }, use) => use((name) => inspect(page, name))
});
export { expect, record };
