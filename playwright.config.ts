import { defineConfig, devices } from '@playwright/test';

// PLAYWRIGHT_PORT lets parallel checkouts run their own dev server.
const port = Number(process.env.PLAYWRIGHT_PORT ?? 5173);

// Specs named `*-perf.spec.ts` time frames, so they must not share the CPU with other tests. Each
// engine gets a second project for them, set as its teardown: Playwright starts it only after
// all of that engine's other tests have finished, and `workers: 1` runs its tests one at a time.
// `--project=webkit` brings `webkit-perf` along (even with a spec file named; `--no-deps` leaves
// it out), and `--project=webkit-perf` runs only the perf specs. On the 2-CPU CI runners, software
// WebKit pans overlapping other tests pushed the 10 ms script budget to 10-13 ms; alone, the same
// pans stay near 6 ms.
const PERF = /-perf\.spec\.ts$/;
const engines = [
  ['chromium', devices['Desktop Chrome']],
  ['firefox', devices['Desktop Firefox']],
  ['webkit', devices['Desktop Safari']],
] as const;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'on-first-retry',
  },
  projects: engines.flatMap(([name, device]) => [
    { name, use: { ...device }, testIgnore: PERF, teardown: `${name}-perf` },
    { name: `${name}-perf`, use: { ...device }, testMatch: PERF, workers: 1 },
  ]),
  webServer: {
    command: `pnpm --filter @devella/playground dev --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
  },
});
