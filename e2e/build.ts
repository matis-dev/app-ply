import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Apart from `dist`, so that a test run never replaces the files of the installed extension. */
export const DIST = fileURLToPath(new URL('.dist', import.meta.url));

export default function build() {
	execFileSync('pnpm', ['build'], {
		env: { ...process.env, APP_PLY_DIST: DIST },
		stdio: 'inherit'
	});
}
