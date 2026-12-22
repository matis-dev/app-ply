import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	fullyParallel: true,
	workers: '50%',
	// Room for two full-page pictures on a busy machine. Each assertion still has its own 5 s.
	timeout: 60_000,
	reporter: [['list'], ['html', { open: 'never' }]],
	globalSetup: './e2e/build.ts',
	use: { trace: 'retain-on-failure' },
	projects: (['light', 'dark'] as const).map((colorScheme) => ({
		name: colorScheme,
		use: { ...devices['Desktop Chrome'], colorScheme }
	}))
});
