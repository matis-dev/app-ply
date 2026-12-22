import { paraglideVitePlugin } from '@inlang/paraglide-js';

/** Where both builds go. The browser tests use a folder of their own. */
export const DIST = process.env.APPLY_DIST ?? 'dist';

export const translations = () =>
	paraglideVitePlugin({
		project: './project.inlang',
		outdir: './src/lib/paraglide',
		strategy: ['cookie', 'baseLocale'],
		emitTsDeclarations: true
	});
