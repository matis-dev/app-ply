import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	fullyParallel: true,
	workers: '50%',
	timeout: 20_000,
	reporter: [['list'], ['html', { open: 'never' }]],
	globalSetup: './e2e/build.ts',
	use: { trace: 'retain-on-failure' },
	projects: (['light', 'dark'] as const).map((colorScheme) => ({
		name: colorScheme,
		use: { ...devices['Desktop Chrome'], colorScheme }
	}))
});
