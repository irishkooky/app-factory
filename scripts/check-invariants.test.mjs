import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { checkInvariants } from './check-invariants.mjs'

function makeFixtureRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'invariants-test-'))
  for (const [relPath, content] of Object.entries(files)) {
    const full = join(dir, relPath)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content)
  }
  return dir
}

test('catches hand-written cloudflare:workers d.ts and missing worker-configuration.d.ts (wan-video regression)', () => {
  const dir = makeFixtureRepo({
    'apps/demo/package.json': JSON.stringify({ name: 'demo' }),
    'apps/demo/wrangler.jsonc': JSON.stringify({ name: 'demo', vars: { REGION: 'ap' } }),
    'apps/demo/tsconfig.json': JSON.stringify({ include: ['src'] }),
    'apps/demo/src/env.d.ts': "declare module 'cloudflare:workers' { export const env: { REGION?: string } }",
  })
  try {
    const violations = checkInvariants(dir)
    const rules = violations.map((v) => v.rule)
    assert.equal(rules.filter((r) => r === 'worker-types-generated-and-included').length, 3)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('catches direct fetch to *.workers.dev (PR #43/#44 error code 1042 regression)', () => {
  const dir = makeFixtureRepo({
    'apps/lab/package.json': JSON.stringify({ name: 'lab' }),
    'apps/lab/wrangler.jsonc': JSON.stringify({ name: 'lab' }),
    'apps/lab/tsconfig.json': JSON.stringify({ include: ['src'] }),
    'apps/lab/src/server/liveness.ts':
      'export async function check() { return fetch("https://hello.ichigoooo.workers.dev/") }',
  })
  try {
    const violations = checkInvariants(dir)
    assert.equal(violations.length, 1)
    assert.equal(violations[0].rule, 'no-workers-dev-fetch')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('catches Mantine TextInput rightSection button without rightSectionPointerEvents="all"', () => {
  const dir = makeFixtureRepo({
    'apps/demo/package.json': JSON.stringify({ name: 'demo' }),
    'apps/demo/wrangler.jsonc': JSON.stringify({ name: 'demo' }),
    'apps/demo/tsconfig.json': JSON.stringify({ include: ['src'] }),
    'apps/demo/src/routes/index.tsx': [
      'export function Search() {',
      '  return <TextInput rightSection={<CloseButton onClick={() => {}} />} />',
      '}',
    ].join('\n'),
  })
  try {
    const violations = checkInvariants(dir)
    assert.equal(violations.length, 1)
    assert.equal(violations[0].rule, 'mantine-right-section-pointer-events')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('allows Mantine TextInput with rightSectionPointerEvents="all" and non-interactive rightSection', () => {
  const dir = makeFixtureRepo({
    'apps/demo/package.json': JSON.stringify({ name: 'demo' }),
    'apps/demo/wrangler.jsonc': JSON.stringify({ name: 'demo' }),
    'apps/demo/tsconfig.json': JSON.stringify({ include: ['src'] }),
    'apps/demo/src/routes/index.tsx': [
      'export function Search() {',
      '  return (',
      '    <>',
      '      <TextInput rightSectionPointerEvents="all" rightSection={<CloseButton onClick={() => {}} />} />',
      '      <TextInput rightSection={<Badge>3</Badge>} />',
      '    </>',
      '  )',
      '}',
    ].join('\n'),
  })
  try {
    const violations = checkInvariants(dir)
    assert.deepEqual(violations, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('catches process.env in worker src, missing service binding target, name mismatch, and pkill -f', () => {
  const dir = makeFixtureRepo({
    'apps/foo/package.json': JSON.stringify({ name: 'wrong-name' }),
    'apps/foo/wrangler.jsonc': JSON.stringify({
      name: 'foo',
      services: [{ binding: 'GHOST', service: 'nonexistent-worker' }],
    }),
    'apps/foo/tsconfig.json': JSON.stringify({ include: ['src', 'worker-configuration.d.ts'] }),
    'apps/foo/worker-configuration.d.ts': 'interface Env {}',
    'apps/foo/src/server.ts': 'export const key = process.env.API_KEY',
    'scripts/dev.sh': '#!/usr/bin/env bash\npkill -f vite\n',
  })
  try {
    const rules = checkInvariants(dir).map((v) => v.rule).sort()
    assert.deepEqual(rules, [
      'app-name-alignment',
      'no-process-env-in-worker-src',
      'no-self-killing-pkill',
      'wrangler-service-bindings-exist',
    ])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('catches eslint-disable and oxlint-disable in hand-written src/ and convex/, ignores generated files', () => {
  const dir = makeFixtureRepo({
    'apps/demo/package.json': JSON.stringify({ name: 'demo' }),
    'apps/demo/wrangler.jsonc': JSON.stringify({ name: 'demo' }),
    'apps/demo/tsconfig.json': JSON.stringify({ include: ['src'] }),
    'apps/demo/src/routeTree.gen.ts': '/* eslint-disable */\nexport const routeTree = {}\n',
    'apps/demo/convex/_generated/api.d.ts': '/* eslint-disable */\nexport const api = {}\n',
    'apps/demo/src/components/Demo.tsx': [
      'import { useEffect } from "react"',
      'export function Demo({ fn }: { fn: () => void }) {',
      '  useEffect(() => {',
      '    fn()',
      '    // eslint-disable-next-line react-hooks/exhaustive-deps',
      '  }, [])',
      '  return null',
      '}',
    ].join('\n'),
    'apps/demo/convex/tasks.ts': '/* oxlint-disable app-factory/convex-use-convex-error */\nexport const x = 1\n',
  })
  try {
    const violations = checkInvariants(dir)
    assert.deepEqual(
      violations.map((v) => ({ rule: v.rule, file: v.file })).sort((a, b) => a.file.localeCompare(b.file)),
      [
        { rule: 'no-lint-disable-directive', file: 'apps/demo/convex/tasks.ts' },
        { rule: 'no-lint-disable-directive', file: 'apps/demo/src/components/Demo.tsx' },
      ],
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
