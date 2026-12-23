#!/usr/bin/env node
// Keeps platform version metadata in line with package.json (the single source of truth).
//   node scripts/sync-version.mjs          update files in place
//   node scripts/sync-version.mjs --check  report drift and exit 1 without writing (used in CI)
//
// - src-tauri/tauri.conf.json must reference "../package.json" for its version.
// - src-tauri/Cargo.toml [package] version mirrors package.json.
// - android/app/build.gradle default versionName mirrors package.json and the default
//   versionCode is derived as major * 10000 + minor * 100 + patch.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const check = process.argv.includes('--check')
const problems = []
const changed = []

const read = (rel) => readFileSync(join(root, rel), 'utf8')

function versionCodeFor(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(version)
  if (!match) throw new Error(`package.json version "${version}" is not semver (x.y.z)`)
  const [major, minor, patch] = match.slice(1).map(Number)
  if (minor > 99 || patch > 99) throw new Error(`minor/patch above 99 cannot be encoded in versionCode: ${version}`)
  return major * 10000 + minor * 100 + patch
}

function update(rel, transform, label) {
  const path = join(root, rel)
  if (!existsSync(path)) {
    problems.push(`${rel} is missing`)
    return
  }
  const before = readFileSync(path, 'utf8')
  const after = transform(before)
  if (after === null) {
    problems.push(`${rel}: could not find ${label}`)
    return
  }
  if (after === before) return
  if (check) problems.push(`${rel}: ${label} is out of sync with package.json`)
  else {
    writeFileSync(path, after)
    changed.push(rel)
  }
}

function replaceOnce(text, pattern, replacement) {
  return pattern.test(text) ? text.replace(pattern, replacement) : null
}

const version = JSON.parse(read('package.json')).version
const code = versionCodeFor(version)

update(
  'src-tauri/tauri.conf.json',
  (text) => {
    const conf = JSON.parse(text)
    if (conf.version === '../package.json') return text
    return replaceOnce(text, /("version"\s*:\s*)"[^"]*"/, '$1"../package.json"')
  },
  '"version": "../package.json"',
)

update(
  'src-tauri/Cargo.toml',
  (text) => replaceOnce(text, /(\[package\][^[]*?\nversion\s*=\s*)"[^"]*"/, `$1"${version}"`),
  '[package] version',
)

update(
  'android/app/build.gradle',
  (text) => {
    const withName = replaceOnce(text, /(System\.getenv\('MAILTRACE_VERSION_NAME'\)\s*\?:\s*)'[^']*'/, `$1'${version}'`)
    return withName && replaceOnce(withName, /(System\.getenv\('MAILTRACE_VERSION_CODE'\)\s*\?:\s*)'[^']*'/, `$1'${code}'`)
  },
  'default versionName/versionCode',
)

if (problems.length > 0) {
  console.error(`Version ${version} (versionCode ${code}):`)
  for (const problem of problems) console.error(`  - ${problem}`)
  if (check) console.error('Run `npm run version:sync` to fix.')
  process.exit(1)
}
console.log(
  changed.length > 0
    ? `Synced version ${version} (versionCode ${code}) into: ${changed.join(', ')}`
    : `All platform files already match version ${version} (versionCode ${code}).`,
)
