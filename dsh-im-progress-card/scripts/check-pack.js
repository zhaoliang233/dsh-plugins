import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

const packageRoot = new URL('..', import.meta.url)
const manifest = JSON.parse(
  await readFile(new URL('package.json', packageRoot), 'utf8')
)
const output = execFileSync(
  'npm',
  ['pack', '--dry-run', '--json', '--ignore-scripts'],
  { cwd: packageRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
)
const parsed = JSON.parse(output)
const [pack] = Array.isArray(parsed) ? parsed : Object.values(parsed)
const actualFiles = pack.files.map((entry) => entry.path).sort()
const expectedFiles = [
  'docs/DETAIL.md',
  'docs/DETAIL.zh.md',
  'CHANGELOG.md',
  'client.js',
  'LICENSE',
  'README.md',
  'cordis.patch.yml',
  'icon.svg',
  'lib/format.js',
  'lib/index.js',
  'lib/renderer.js',
  'locale/en.json',
  'locale/zh.json',
  'package.json'
].sort()

assert.equal(pack.name, manifest.name)
assert.equal(pack.version, manifest.version)
assert.deepEqual(actualFiles, expectedFiles)
console.log(`package contents verified (${actualFiles.length} files, ${pack.size} bytes)`)
