import { defineConfig } from 'vitest/config'

// vite.config.ts は Workers 向けの plugin を含むので、テストは専用設定で動かす。
// convex/ の関数は convex-test で edge-runtime 上に載せて検証する。
export default defineConfig({
  test: {
    environment: 'edge-runtime',
    include: ['convex/**/*.test.ts'],
  },
})
