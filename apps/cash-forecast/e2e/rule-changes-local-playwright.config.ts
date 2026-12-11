import { defineConfig, devices } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))

/**
 * すでに起動しているローカルの画面（vp run dev）に対してだけ動かす。
 * webServer は上げない。Convex の向き先は spec 側で 127.0.0.1:3210 以外を拒否する。
 */
export default defineConfig({
  testDir: root,
  testMatch: /rule-changes-local\.playwright\.ts/,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  timeout: 180_000,
  expect: { timeout: 30_000 },
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /global\.setup\.ts/ },
    {
      name: 'chromium',
      dependencies: ['setup'],
      testMatch: /rule-changes-local\.playwright\.ts/,
    },
  ],
})
