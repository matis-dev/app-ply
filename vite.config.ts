import { defineConfig } from 'vitest/config';
import { sveltekit } from '@sveltejs/kit/vite';
import { extension } from './src/extension/adapter.ts';
import { DIST, translations } from './vite.shared.ts';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			adapter: extension(`${DIST}/extension`),
			// Extension pages have no server to answer other addresses, and names may not start with "_".
			router: { type: 'hash' },
			appDir: 'app'
		}),

		translations()
	],
	test: {
		expect: { requireAssertions: true },
		coverage: {
			include: ['src/lib/**/*.ts', 'src/helper/**/*.ts'],
			// These only connect parts: the browser tests run pdfjs.ts, and helper.spec.ts starts cli.ts.
			exclude: [
				'src/lib/paraglide/**',
				'src/lib/pdf/pdfjs.ts',
				'src/helper/{cli,main}.ts',
				'**/*.spec.ts'
			],
			thresholds: { branches: 100 }
		},
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
