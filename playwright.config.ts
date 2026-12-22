import { defineConfig, devices } from '@playwright/test';

const port = 4179;

export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	fullyParallel: true,
	workers: '50%',
	timeout: 20_000,
	reporter: [['list'], ['html', { open: 'never' }]],
	use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
	projects: (['light', 'dark'] as const).map((colorScheme) => ({
		name: colorScheme,
		use: { ...devices['Desktop Chrome'], colorScheme }
	})),
	webServer: {
		// The stand-in `claude` comes first on PATH, so no test reaches a real AI.
		command: `pnpm exec vite build && pnpm exec vite preview --port ${port} --strictPort`,
		env: { PATH: `${import.meta.dirname}/e2e/bin:${process.env.PATH}` },
		port,
		timeout: 90_000
	}
});
