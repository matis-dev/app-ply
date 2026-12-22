import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { DIST, translations } from './vite.shared.ts';

/** The helper: one file that Node runs, with everything it needs inside. */
export default defineConfig({
	plugins: [svelte({ configFile: false }), translations()],
	ssr: { noExternal: true },
	build: {
		ssr: 'src/helper/main.ts',
		outDir: `${DIST}/helper`,
		// The start script written by `pnpm helper:install` stays.
		emptyOutDir: false,
		assetsInlineLimit: Infinity,
		rolldownOptions: { output: { entryFileNames: 'main.js', codeSplitting: false } }
	}
});
