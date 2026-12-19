import { defineConfig } from '@playwright/test';

const out = process.env.PP_OUT ?? '/out';
const viewport = JSON.parse(process.env.PP_VIEWPORT ?? '{"width":1280,"height":720}');

export default defineConfig({
  testDir: '.',
  testMatch: process.env.PP_TEST ?? '*.spec.mjs',
  outputDir: `${out}/results`,
  snapshotPathTemplate: `${out}/refs/{arg}{ext}`,
  updateSnapshots: process.env.PP_MODE === 'write' ? 'all' : 'none',
  workers: 1,
  retries: 0,
  reporter: [['line']],
  use: {
    baseURL: process.env.PP_APP_URL,
    viewport,
    video: { mode: 'on', size: viewport },
    trace: 'retain-on-failure',
    reducedMotion: 'reduce',
    launchOptions: { args: ['--disable-dev-shm-usage'] },
  },
});
