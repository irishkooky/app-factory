import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { checkTestDiscovery } from './check-test-discovery.mjs'

function makeFixtureRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'test-discovery-'))
  for (const [relPath, content] of Object.entries(files)) {
    const full = join(dir, relPath)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content)
  }
  return dir
}

test('catches hardcoded test file list silently skipping newly added tests (sake-log regression)', () => {
  const dir = makeFixtureRepo({
    'apps/sake/package.json': JSON.stringify({
      name: 'sake',
      scripts: { test: 'node --experimental-strip-types src/lib/a.test.ts' },
    }),
    'apps/sake/src/lib/a.test.ts': 'export {}',
    'apps/sake/src/lib/b.test.ts': 'export {}',
  })
  try {
    const violations = checkTestDiscovery(dir)
    assert.equal(violations.length, 1)
    assert.equal(violations[0].rule, 'no-hardcoded-test-files')
    assert.match(violations[0].message, /src\/lib\/b\.test\.ts/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('catches app with unit tests but no package.json test script (cash-forecast regression)', () => {
  const dir = makeFixtureRepo({
    'apps/forecast/package.json': JSON.stringify({ name: 'forecast', scripts: { build: 'vite build' } }),
    'apps/forecast/src/lib/math.test.ts': 'export {}',
  })
  try {
    const violations = checkTestDiscovery(dir)
    assert.equal(violations.length, 1)
    assert.equal(violations[0].rule, 'missing-test-script')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('allows auto-discovering test commands (vp test, vitest run, node --test glob)', () => {
  const dir = makeFixtureRepo({
    'apps/a/package.json': JSON.stringify({ name: 'a', scripts: { test: 'vp test --run' } }),
    'apps/a/src/a.test.ts': 'export {}',
    'apps/b/package.json': JSON.stringify({
      name: 'b',
      scripts: { test: "node --test --experimental-strip-types 'src/**/*.test.ts'" },
    }),
    'apps/b/src/b.test.ts': 'export {}',
    'apps/c/package.json': JSON.stringify({ name: 'c', scripts: { test: 'vitest run' } }),
    'apps/c/convex/c.test.ts': 'export {}',
    'apps/no-tests/package.json': JSON.stringify({ name: 'no-tests', scripts: {} }),
    'apps/no-tests/e2e/smoke.test.ts': 'export {}',
  })
  try {
    assert.deepEqual(checkTestDiscovery(dir), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
