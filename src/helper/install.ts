import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { EXTENSION_ID } from '../extension/manifest.ts';
import { HELPER } from '../lib/messages.ts';

type Places = {
	/** The folder where Chrome looks for helpers. */
	hosts: string;
	/** The folder with the built helper. */
	helper: string;
	/** This Chrome runs in Flatpak's sandbox and sees neither the helper nor Node. */
	flatpak?: boolean;
};
export type Outcome = 'installed' | 'removed' | 'not-built' | 'not-ours';

const ORIGIN = `chrome-extension://${EXTENSION_ID}/`;
const START = 'app-ply-helper';
const quote = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

/** The Chromes in a home folder. One from Flatpak keeps its settings in a folder of its own. */
export function chromes(home: string): Omit<Places, 'helper'>[] {
	const inside = (config: string) => join(home, config, 'google-chrome/NativeMessagingHosts');
	const sandbox = '.var/app/com.google.Chrome';
	return [
		{ hosts: inside('.config') },
		...(existsSync(join(home, sandbox))
			? [{ hosts: inside(`${sandbox}/config`), flatpak: true }]
			: [])
	];
}

/** A file with our name that we did not write stays as it is. */
function isOurs(file: string) {
	if (!existsSync(file)) return true;
	try {
		const { allowed_origins: origins } = JSON.parse(readFileSync(file, 'utf8')) as {
			allowed_origins?: unknown;
		};
		return Array.isArray(origins) && origins.length === 1 && origins[0] === ORIGIN;
	} catch {
		return false;
	}
}

/**
 * Tells Chrome where the helper is. A Chrome started from the desktop does not know the terminal's
 * search path, so the start script keeps it, together with the full path of Node.
 */
export function install(
	{ hosts, helper, flatpak }: Places,
	node: string,
	searchPath: string
): Outcome {
	const program = join(helper, 'main.js');
	const start = join(helper, START);
	const file = join(hosts, `${HELPER}.json`);
	if (!existsSync(program)) return 'not-built';
	if (!isOurs(file)) return 'not-ours';

	// Tools that pnpm adds for its own scripts are not the owner's.
	const folders = searchPath
		.split(':')
		.filter((folder) => isAbsolute(folder) && !folder.includes('node_modules'));
	writeFileSync(
		start,
		`#!/bin/sh\nPATH=${quote(folders.join(':'))}\nexport PATH\nexec ${quote(node)} ${quote(program)}\n`,
		{ mode: 0o755 }
	);
	mkdirSync(hosts, { recursive: true });
	const bridge = join(hosts, START);
	if (flatpak)
		writeFileSync(bridge, `#!/bin/sh\nexec flatpak-spawn --host ${quote(start)}\n`, {
			mode: 0o755
		});
	const host = {
		name: HELPER,
		description: 'Runs the AI tool and prints PDFs for the app-ply extension.',
		path: flatpak ? bridge : start,
		type: 'stdio',
		allowed_origins: [ORIGIN]
	};
	writeFileSync(file, `${JSON.stringify(host, null, '\t')}\n`);
	return 'installed';
}

export function remove({ hosts, helper, flatpak }: Places): Outcome {
	const file = join(hosts, `${HELPER}.json`);
	if (!isOurs(file)) return 'not-ours';
	rmSync(file, { force: true });
	rmSync(join(helper, START), { force: true });
	if (flatpak) rmSync(join(hosts, START), { force: true });
	return 'removed';
}
