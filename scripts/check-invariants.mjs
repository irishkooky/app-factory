#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'

const BINDING_KEYS = [
  'services',
  'r2_buckets',
  'kv_namespaces',
  'd1_databases',
  'ai',
  'vars',
  'durable_objects',
  'ratelimits',
]

const MANTINE_INPUT_COMPONENTS = new Set([
  'TextInput',
  'PasswordInput',
  'NumberInput',
  'Select',
  'Textarea',
  'Autocomplete',
  'TagsInput',
  'MultiSelect',
  'Input',
])

const INTERACTIVE_RIGHT_SECTION_RE =
  /<(?:Button|ActionIcon|CloseButton|CopyButton|UnstyledButton|button)\b/

export function stripJsonComments(text) {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]
    if (inString) {
      out += ch
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++
      out += '\n'
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        if (text[i] === '\n') out += '\n'
        i++
      }
      i++
      continue
    }
    out += ch
  }
  return out.replace(/,\s*([}\]])/g, '$1')
}

function parseJsonc(filePath) {
  return JSON.parse(stripJsonComments(readFileSync(filePath, 'utf8')))
}

function walkFiles(dir, predicate, results = []) {
  if (!existsSync(dir)) return results
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '.wrangler' ||
      entry.name === '_generated'
    ) {
      continue
    }
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      walkFiles(full, predicate, results)
    } else if (predicate(full, entry.name)) {
      results.push(full)
    }
  }
  return results
}

function lineNumberAt(text, index) {
  let line = 1
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === '\n') line++
  }
  return line
}

function findMatchingDelimiter(text, openIndex, openChar, closeChar) {
  let depth = 0
  let inString = null
  let escaped = false
  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === inString) {
        inString = null
      }
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inString = ch
      continue
    }
    if (ch === openChar) depth++
    else if (ch === closeChar) {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

function findJsxOpeningTags(text) {
  const tags = []
  const tagStartRe = /<([A-Z][A-Za-z0-9.]*)(?=[\s/>])/g
  let match
  while ((match = tagStartRe.exec(text)) !== null) {
    const name = match[1]
    if (!MANTINE_INPUT_COMPONENTS.has(name)) continue
    let i = match.index + match[0].length
    let braceDepth = 0
    let inString = null
    let escaped = false
    while (i < text.length) {
      const ch = text[i]
      if (inString) {
        if (escaped) escaped = false
        else if (ch === '\\') escaped = true
        else if (ch === inString) inString = null
        i++
        continue
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        inString = ch
        i++
        continue
      }
      if (ch === '{') {
        braceDepth++
        i++
        continue
      }
      if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1)
        i++
        continue
      }
      if (ch === '>' && braceDepth === 0) {
        tags.push({
          name,
          index: match.index,
          raw: text.slice(match.index, i + 1),
        })
        break
      }
      i++
    }
  }
  return tags
}

export function checkInvariants(repoRoot) {
  const violations = []
  const appsDir = join(repoRoot, 'apps')
  const rel = (p) => relative(repoRoot, p)

  const appDirs = existsSync(appsDir)
    ? readdirSync(appsDir)
        .filter((name) => !name.startsWith('.') && statSync(join(appsDir, name)).isDirectory())
        .sort()
    : []

  const declaredWorkers = new Set()
  const appMetadata = []

  for (const appName of appDirs) {
    const appPath = join(appsDir, appName)
    const pkgPath = join(appPath, 'package.json')
    const wranglerPath = join(appPath, 'wrangler.jsonc')
    const tsconfigPath = join(appPath, 'tsconfig.json')

    const pkg = existsSync(pkgPath) ? parseJsonc(pkgPath) : null
    const wrangler = existsSync(wranglerPath) ? parseJsonc(wranglerPath) : null
    const tsconfig = existsSync(tsconfigPath) ? parseJsonc(tsconfigPath) : null

    if (wrangler && typeof wrangler.name === 'string') {
      declaredWorkers.add(wrangler.name)
    }

    appMetadata.push({ appName, appPath, pkgPath, wranglerPath, tsconfigPath, pkg, wrangler, tsconfig })
  }

  for (const app of appMetadata) {
    const { appName, appPath, pkgPath, wranglerPath, tsconfigPath, pkg, wrangler, tsconfig } = app

    // 1. App folder name == package.json name == wrangler.jsonc name
    if (pkg && pkg.name !== appName) {
      violations.push({
        rule: 'app-name-alignment',
        file: rel(pkgPath),
        line: 1,
        message: `package.json の name ("${pkg.name}") がディレクトリ名 "${appName}" と一致しません。apps/<name>/package.json の name を "${appName}" に揃えてください。`,
      })
    }
    if (wrangler && wrangler.name !== appName) {
      violations.push({
        rule: 'app-name-alignment',
        file: rel(wranglerPath),
        line: 1,
        message: `wrangler.jsonc の name ("${wrangler.name}") がディレクトリ名 "${appName}" と一致しません。apps/<name>/wrangler.jsonc の name を "${appName}" に揃えてください。`,
      })
    }

    // 2. Service bindings must reference an existing Worker in apps/*/wrangler.jsonc
    if (wrangler && Array.isArray(wrangler.services)) {
      for (const svc of wrangler.services) {
        if (svc && typeof svc.service === 'string' && !declaredWorkers.has(svc.service)) {
          violations.push({
            rule: 'wrangler-service-bindings-exist',
            file: rel(wranglerPath),
            line: 1,
            message: `services の参照先 Worker "${svc.service}" が apps/*/wrangler.jsonc に存在しません。存在しない Worker を書くと wrangler deploy が失敗します。`,
          })
        }
      }
    }

    const srcDir = join(appPath, 'src')
    const srcFiles = walkFiles(srcDir, (_full, name) => /\.(ts|tsx|js|jsx|mjs)$/.test(name))
    let usesCloudflareWorkers = false

    for (const file of srcFiles) {
      const text = readFileSync(file, 'utf8')
      const isTestFile = /\.test\.(ts|tsx|js|jsx|mjs)$/.test(file)

      if (/['"]cloudflare:workers['"]/.test(text)) {
        usesCloudflareWorkers = true
      }

      // 3a. No hand-written declare module 'cloudflare:workers'
      const handDeclareMatch = text.match(/declare\s+module\s+['"]cloudflare:workers['"]/)
      if (handDeclareMatch) {
        violations.push({
          rule: 'worker-types-generated-and-included',
          file: rel(file),
          line: lineNumberAt(text, handDeclareMatch.index),
          message:
            'cloudflare:workers の型を手書きしないでください。`vp run cf-typegen`（wrangler types）で worker-configuration.d.ts を生成し、tsconfig.json の include に "worker-configuration.d.ts" を追加してください。',
        })
      }

      // 4. No direct fetch() to *.workers.dev inside Worker src/
      if (!isTestFile) {
        const fetchRe = /\bfetch\s*\(/g
        let fm
        while ((fm = fetchRe.exec(text)) !== null) {
          const openParen = fm.index + fm[0].length - 1
          const closeParen = findMatchingDelimiter(text, openParen, '(', ')')
          if (closeParen === -1) continue
          const argsSlice = text.slice(openParen, closeParen + 1)
          if (/\.workers\.dev\b/.test(argsSlice)) {
            violations.push({
              rule: 'no-workers-dev-fetch',
              file: rel(file),
              line: lineNumberAt(text, fm.index),
              message:
                'Worker から同一ゾーンの *.workers.dev への直接 fetch() は本番で HTTP 404 (error code: 1042) になります。wrangler.jsonc の services に Service Binding を追加し、env.<BINDING>.fetch(...) を使ってください。',
            })
          }
        }
      }

      // 5. No process.env in Worker src/
      if (!isTestFile) {
        const procEnvRe = /\bprocess\.env\b/g
        let pm
        while ((pm = procEnvRe.exec(text)) !== null) {
          violations.push({
            rule: 'no-process-env-in-worker-src',
            file: rel(file),
            line: lineNumberAt(text, pm.index),
            message:
              'Worker の src/ で process.env を読まないでください。`import { env } from "cloudflare:workers"`（または動的 import）と Reflect.get(env, name) を使ってください。',
          })
        }
      }

      // 6. Mantine Input rightSection interactive button requires rightSectionPointerEvents="all"
      if (/\.(tsx|jsx)$/.test(file) && !isTestFile) {
        for (const tag of findJsxOpeningTags(text)) {
          const rsMatch = tag.raw.match(/\brightSection\s*=\s*\{/)
          if (!rsMatch) continue
          const openBrace = rsMatch.index + rsMatch[0].length - 1
          const closeBrace = findMatchingDelimiter(tag.raw, openBrace, '{', '}')
          if (closeBrace === -1) continue
          const rsBody = tag.raw.slice(openBrace, closeBrace + 1)
          if (!INTERACTIVE_RIGHT_SECTION_RE.test(rsBody)) continue
          if (!/\brightSectionPointerEvents\s*=\s*(?:['"]all['"]|\{\s*['"]all['"]\s*\})/.test(tag.raw)) {
            violations.push({
              rule: 'mantine-right-section-pointer-events',
              file: rel(file),
              line: lineNumberAt(text, tag.index),
              message: `<${tag.name}> の rightSection に操作可能なボタンがありますが rightSectionPointerEvents="all" がありません。Mantine v9 では既定が pointer-events: none で押せないため rightSectionPointerEvents="all" を付けてください。`,
            })
          }
        }
      }
    }

    // 8. No eslint-disable / oxlint-disable directives in hand-written src/ or convex/
    const convexFiles = walkFiles(join(appPath, 'convex'), (_full, name) =>
      /\.(ts|tsx|js|jsx|mjs)$/.test(name),
    )
    const disableRe =
      /\/\/[^\n]*\b(?:eslint|oxlint)-disable(?:-next-line|-line)?\b|\/\*[\s\S]*?\b(?:eslint|oxlint)-disable(?:-next-line|-line)?\b[\s\S]*?\*\//g
    for (const file of [...srcFiles, ...convexFiles]) {
      if (basename(file) === 'routeTree.gen.ts') continue
      const text = readFileSync(file, 'utf8')
      let dm
      disableRe.lastIndex = 0
      while ((dm = disableRe.exec(text)) !== null) {
        violations.push({
          rule: 'no-lint-disable-directive',
          file: rel(file),
          line: lineNumberAt(text, dm.index),
          message:
            '手書きコードで eslint-disable / oxlint-disable による Lint 抑制は禁止です。react-hooks/exhaustive-deps は最新コールバックを useRef に同期するなどして依存配列を正しく満たし、Convex の運用者向けエラーは明示的な Error サブクラスを使ってください。',
        })
      }
    }

    // 3b. worker-configuration.d.ts existence & tsconfig include when bindings or cloudflare:workers are used
    const hasBindings = Boolean(
      wrangler && BINDING_KEYS.some((key) => wrangler[key] !== undefined),
    )
    const workerTypesPath = join(appPath, 'worker-configuration.d.ts')
    const hasWorkerTypes = existsSync(workerTypesPath)
    if (usesCloudflareWorkers || hasBindings || hasWorkerTypes) {
      if (!hasWorkerTypes) {
        violations.push({
          rule: 'worker-types-generated-and-included',
          file: rel(wranglerPath),
          line: 1,
          message:
            'wrangler.jsonc に bindings があるか cloudflare:workers を参照していますが worker-configuration.d.ts がありません。`vp run cf-typegen` を実行し、tsconfig.json の include に "worker-configuration.d.ts" を追加してください。',
        })
      }
      if (tsconfig && (!Array.isArray(tsconfig.include) || !tsconfig.include.includes('worker-configuration.d.ts'))) {
        violations.push({
          rule: 'worker-types-generated-and-included',
          file: rel(tsconfigPath),
          line: 1,
          message:
            'tsconfig.json の include に "worker-configuration.d.ts" が含まれていません。既定の ["src"] だけでは Env 型が拾われず tsc が落ちます。',
        })
      }
    }
  }

  // 7. No self-killing pkill -f / pgrep -f ... | xargs kill in scripts
  const scriptRoots = [
    join(repoRoot, 'scripts'),
    ...appDirs.map((appName) => join(appsDir, appName, 'scripts')),
  ]
  const selfPath = resolve(import.meta.filename)
  for (const dir of scriptRoots) {
    const files = walkFiles(dir, (_full, name) => /\.(sh|bash|mjs|js|ts)$/.test(name))
    for (const file of files) {
      if (resolve(file) === selfPath || /\.test\.(mjs|js|ts)$/.test(file)) continue
      const text = readFileSync(file, 'utf8')
      const pkillRe = /\bpkill\s+-[^\n]*f\b|\bpgrep\s+-[^\n]*f[^\n]*\|\s*xargs[^\n]*\bkill\b/g
      let km
      while ((km = pkillRe.exec(text)) !== null) {
        violations.push({
          rule: 'no-self-killing-pkill',
          file: rel(file),
          line: lineNumberAt(text, km.index),
          message:
            'pkill -f / pgrep -f | xargs kill は自分自身のシェルに一致して自滅します。PID を控えるか `lsof -i :<port>` で PID を引いて `kill $PID` してください。',
        })
      }
    }
  }

  return violations
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = resolve(process.argv[2] ?? process.cwd())
  const violations = checkInvariants(root)
  if (violations.length > 0) {
    for (const v of violations) {
      console.error(`${v.file}:${v.line}: error [${v.rule}] ${v.message}`)
    }
    console.error(`\nFound ${violations.length} invariant violation(s).`)
    process.exit(1)
  }
  console.log('All repository invariants passed.')
}
