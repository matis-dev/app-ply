import { homedir } from 'node:os';
import { join } from 'node:path';
import { install, remove, type Outcome } from './install.ts';

/** `pnpm helper:install` and `pnpm helper:remove`. */
const hosts = join(homedir(), '.config/google-chrome/NativeMessagingHosts');
const helper = join(import.meta.dirname, '../../dist/helper');

const texts: Record<Outcome, string> = {
	installed: `The helper is installed. Chrome finds it through a file in ${hosts}.`,
	removed: 'The helper is removed.',
	'not-built': 'There is no helper to install yet. Run "pnpm build" first.',
	'not-ours': `Another program uses the same name in ${hosts}. Nothing was changed.`
};
const outcome =
	process.argv[2] === 'remove'
		? remove({ hosts, helper })
		: install({ hosts, helper }, process.execPath, process.env.PATH ?? '');
console.log(texts[outcome]);
process.exitCode = outcome === 'installed' || outcome === 'removed' ? 0 : 1;
