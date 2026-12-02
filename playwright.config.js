import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

const port = process.env.IOT52_PORT ?? '4173';
const baseURL = `http://127.0.0.1:${port}/practica-5-2-sensores-iot/`;
const chrome = existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined;

export default defineConfig({
  testDir: './tests/browser',
  workers: 2,
  use: { baseURL, channel: process.env.IOT52_BROWSER_CHANNEL ?? chrome, trace: 'retain-on-failure' },
  webServer: { command: 'node scripts/serve.mjs', url: baseURL, reuseExistingServer: true, timeout: 10000 },
});
