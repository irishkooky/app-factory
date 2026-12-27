#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const TEST_FILE_RE = /\.test\.(?:ts|tsx|js|jsx|mjs)$/
const HARDCODED_TEST_FILE_RE = /(?:^|[\s'"])([^\s'"]*\.test\.(?:ts|tsx|js|jsx|mjs))(?=$|[\s'"])/g

function walkUnitTestFiles(dir, results = []) {
  if (!existsSync(dir)) return results
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '.wrangler' ||
      entry.name === '_generated' ||
      entry.name === 'e2e'
    ) {
      continue
    }
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      walkUnitTestFiles(full, results)
    } else if (TEST_FILE_RE.test(entry.name)) {
      results.push(full)
    }
  }
  return results
}

export function checkTestDiscovery(repoRoot) {
  const violations = []
  const appsDir = join(repoRoot, 'apps')
  if (!existsSync(appsDir)) return violations

  const rel = (p) => relative(repoRoot, p)
  const appDirs = readdirSync(appsDir)
    .filter((name) => !name.startsWith('.') && statSync(join(appsDir, name)).isDirectory())
    .sort()

  for (const appName of appDirs) {
    const appPath = join(appsDir, appName)
    const pkgPath = join(appPath, 'package.json')
    if (!existsSync(pkgPath)) continue

    const testFiles = [
      ...walkUnitTestFiles(join(appPath, 'src')),
      ...walkUnitTestFiles(join(appPath, 'convex')),
    ]
      .map((f) => relative(appPath, f))
      .sort()

    if (testFiles.length === 0) continue

    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    const testScript = pkg?.scripts?.test

    if (typeof testScript !== 'string' || testScript.trim().length === 0) {
      violations.push({
        rule: 'missing-test-script',
        file: rel(pkgPath),
        message: `${appName} には ${testFiles.length} 件の単体テストがあるのに package.json に "test" スクリプトがありません。"test": "vp test --run" 等を追加して自動実行できるようにしてください。`,
      })
      continue
    }

    const hardcoded = []
    let match
    HARDCODED_TEST_FILE_RE.lastIndex = 0
    while ((match = HARDCODED_TEST_FILE_RE.exec(testScript)) !== null) {
      const token = match[1]
      if (!token.includes('*')) {
        hardcoded.push(token)
      }
    }

    if (hardcoded.length > 0) {
      const listed = new Set(hardcoded)
      const skipped = testFiles.filter((f) => !listed.has(f))
      const skippedNote =
        skipped.length > 0
          ? `（現在 ${skipped.length}/${testFiles.length} 件が暗黙スキップ中: ${skipped.join(', ')}）`
          : ''
      violations.push({
        rule: 'no-hardcoded-test-files',
        file: rel(pkgPath),
        message: `package.json の "test" スクリプトがテストファイルを個別列挙しています${skippedNote}。新規テストの取りこぼしを防ぐため、"vp test --run" や "node --test --experimental-strip-types 'src/**/*.test.ts'" のような自動検出コマンドに変えてください。`,
      })
    }
  }

  return violations
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = resolve(process.argv[2] ?? process.cwd())
  const violations = checkTestDiscovery(root)
  if (violations.length > 0) {
    for (const v of violations) {
      console.error(`${v.file}: error [${v.rule}] ${v.message}`)
    }
    console.error(`\nFound ${violations.length} test discovery violation(s).`)
    process.exit(1)
  }
  console.log('All app test scripts use automatic test discovery.')
}
