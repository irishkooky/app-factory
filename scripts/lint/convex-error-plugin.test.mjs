import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'

const REPO_ROOT = resolve(import.meta.dirname, '..', '..')
const CONFIG_PATH = join(REPO_ROOT, '.oxlintrc.json')
const APPS_DIR = join(REPO_ROOT, 'apps')

function withFixture(filename, content, fn) {
  const appDir = mkdtempSync(join(APPS_DIR, '.tmp-convex-lint-test-'))
  try {
    const convexDir = join(appDir, 'convex')
    mkdirSync(convexDir, { recursive: true })
    const file = join(convexDir, filename)
    writeFileSync(file, content)
    return fn(file)
  } finally {
    rmSync(appDir, { recursive: true, force: true })
  }
}

function runLint(targetPath) {
  try {
    const stdout = execFileSync('vp', ['lint', '-c', CONFIG_PATH, targetPath], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { exitCode: 0, output: stdout }
  } catch (err) {
    return {
      exitCode: err.status ?? 1,
      output: `${err.stdout ?? ''}${err.stderr ?? ''}`,
    }
  }
}

test('catches plain throw new Error in apps/*/convex/*.ts (historical PR #24 regression)', () => {
  withFixture(
    'rules.ts',
    [
      'export function create(identity: unknown) {',
      '  if (!identity) {',
      '    throw new Error("ログインが必要です");',
      '  }',
      '}',
    ].join('\n'),
    (file) => {
      const result = runLint(file)
      assert.equal(result.exitCode, 1)
      assert.match(result.output, /app-factory\(convex-use-convex-error\)/)
      assert.match(result.output, /ConvexError/)
    },
  )
})

test('allows ConvexError and explicit Error subclass for operator-only config errors', () => {
  withFixture(
    'billing.ts',
    [
      'class OperatorConfigError extends Error {}',
      'class ConvexError extends Error {}',
      'export function check(ok: boolean, configured: boolean) {',
      '  if (!configured) throw new OperatorConfigError("STRIPE_SECRET_KEY missing");',
      '  if (!ok) throw new ConvexError("ログインが必要です");',
      '}',
    ].join('\n'),
    (file) => {
      const result = runLint(file)
      assert.equal(result.exitCode, 0, result.output)
    },
  )
})
