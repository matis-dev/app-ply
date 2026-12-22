import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-auto';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	// Loopback only: the server can run the owner's AI tools.
	server: { host: '127.0.0.1' },
	preview: { host: '127.0.0.1' },
	plugins: [
		{
			// Vite's preview compression hides a closed connection from SvelteKit until the reply starts,
			// so pressing Cancel would leave the AI tool running. Localhost needs no compression.
			name: 'no-preview-compression',
			configurePreviewServer({ middlewares }) {
				middlewares.use((request, _response, next) => {
					delete request.headers['accept-encoding'];
					next();
				});
			}
		},

		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapter-auto for a list.
			// If your environment is not supported, or you settled on a specific environment, switch out the adapter.
			// See https://svelte.dev/docs/kit/adapters for more information about adapters.
			adapter: adapter()
		}),

		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			strategy: ['cookie', 'baseLocale'],
			emitTsDeclarations: true
		})
	],
	test: {
		expect: { requireAssertions: true },
		coverage: {
			include: ['src/lib/**/*.ts', 'src/hooks.server.ts', 'src/routes/api/**/*.ts'],
			// pdfjs.ts only wires the browser worker; the e2e profile flow runs it.
			exclude: ['src/lib/paraglide/**', 'src/lib/pdf/pdfjs.ts', '**/*.spec.ts'],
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
