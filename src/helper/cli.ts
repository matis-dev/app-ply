import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromes, install, remove, type Outcome } from './install.ts';

/** `pnpm helper:install` and `pnpm helper:remove`, for every Chrome of this user. */
const dist = process.env.APP_PLY_DIST ?? join(import.meta.dirname, '../../dist');
const helper = resolve(dist, 'helper');

const texts: Record<Outcome, (hosts: string) => string> = {
	installed: (hosts) => `The helper is installed. Chrome finds it through a file in ${hosts}.`,
	removed: () => 'The helper is removed.',
	'not-built': () => 'There is no helper to install yet. Run "pnpm build" first.',
	'not-ours': (hosts) =>
		`Another program uses the same name in ${hosts}. Nothing was changed there.`
};
const lines = new Set<string>();
for (const chrome of chromes(homedir())) {
	const places = { ...chrome, helper };
	const outcome =
		process.argv[2] === 'remove'
			? remove(places)
			: install(places, process.execPath, process.env.PATH ?? '');
	lines.add(texts[outcome](chrome.hosts));
	if (outcome === 'installed' && chrome.flatpak)
		lines.add(
			'Chrome from Flatpak needs a permission for this once: see "Chrome from Flatpak" in README.md.'
		);
	if (outcome === 'not-built' || outcome === 'not-ours') process.exitCode = 1;
}
console.log([...lines].join('\n'));
