import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import plugin, {
  DSH_COMPATIBILITY_RANGE,
  DSH_RELEASE_FLOOR,
  DSH_RELEASE_LINE,
  VERIFIED_DSH_VERSIONS,
  applyForVersion,
  classifyDshVersion,
} from '../lib/index.js'

const manifest = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8')
)
const installScript = await readFile(new URL('../install.sh', import.meta.url), 'utf8')
const uninstallScript = await readFile(new URL('../uninstall.sh', import.meta.url), 'utf8')

test('manifest declares a publishable Host-only bundle', () => {
  assert.equal(manifest.name, 'dsh-im-thread-sessions')
  assert.match(manifest.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/)
  assert.equal(manifest.license, 'MIT')
  assert.equal(manifest.engines.node, '>=20')
  assert.equal(manifest.publishConfig.access, 'public')
  assert.notEqual(manifest.private, true)
  assert.equal(manifest.main, 'lib/index.js')
  assert.equal(manifest.exports['.'], './lib/index.js')
  assert.equal(manifest.exports['./cordis.patch.yml'], './cordis.patch.yml')
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.deepEqual(manifest.dsh.client, {
    platform: 'web',
    inject: ['@deepseek-ai/dsh-client-ui-plugin-manager']
  })
  assert.equal(manifest.repository.url, 'git+https://github.com/zhaoliang233/dsh-plugins.git')
  assert.equal(manifest.repository.directory, 'dsh-im-thread-sessions')
  assert.equal(manifest.scripts.prepublishOnly, 'npm run publish:check')
  for (const entry of ['lib', 'client.js', 'cordis.patch.yml', 'README.md', 'CHANGELOG.md', 'LICENSE']) {
    assert.ok(manifest.files.includes(entry), `${entry} is not in files`)
  }
  assert.deepEqual(manifest.dshCompatibility, {
    policy: 'compatible-release-line',
    package: '@deepseek-ai/dsh',
    range: '>=0.4.0-alpha.1 <0.4.1',
    verifiedVersions: ['0.4.0-alpha.1', '0.4.0-rc.1'],
    futureVersionsRequireCapabilityChecks: true,
  })
  assert.equal(manifest.engines.dsh, manifest.dshCompatibility.range)
  assert.equal(installScript.includes('--config.minimumReleaseAge=0'), true)
  assert.equal(uninstallScript.includes('remove dsh-im-thread-sessions'), true)
  assert.equal(uninstallScript.includes('--config.minimumReleaseAge=0'), true)
})

test('release line, floor, and verified list stay in sync across manifest, install.sh, and lib', () => {
  assert.equal(DSH_COMPATIBILITY_RANGE, manifest.dshCompatibility.range)
  assert.equal(DSH_COMPATIBILITY_RANGE, manifest.engines.dsh)
  assert.deepEqual(VERIFIED_DSH_VERSIONS, manifest.dshCompatibility.verifiedVersions)
  const nextPatch = DSH_RELEASE_LINE.replace(/(\d+)$/u, digits => String(Number(digits) + 1))
  assert.equal(
    DSH_COMPATIBILITY_RANGE,
    `>=${DSH_RELEASE_LINE}-${DSH_RELEASE_FLOOR.channel}.${DSH_RELEASE_FLOOR.sequence} <${nextPatch}`
  )
  assert.equal(installScript.includes(`DSH_COMPATIBILITY_RANGE="${DSH_COMPATIBILITY_RANGE}"`), true)
  assert.equal(installScript.includes(`DSH_VERIFIED_VERSIONS="${VERIFIED_DSH_VERSIONS.join(' ')}"`), true)
  assert.equal(installScript.includes(`DSH_RELEASE_LINE="${DSH_RELEASE_LINE}"`), true)
  assert.equal(installScript.includes(`DSH_RELEASE_FLOOR_CHANNEL="${DSH_RELEASE_FLOOR.channel}"`), true)
  assert.equal(installScript.includes(`DSH_RELEASE_FLOOR_SEQUENCE=${DSH_RELEASE_FLOOR.sequence}`), true)
})

test('version gate accepts the declared line and rejects everything else', () => {
  assert.equal(classifyDshVersion('0.4.0-alpha.1').supported, true)
  assert.equal(classifyDshVersion('0.4.0-alpha.1').verified, true)
  assert.equal(classifyDshVersion('0.4.0-rc.1').verified, true)
  assert.equal(classifyDshVersion('0.4.0').supported, true)
  assert.equal(classifyDshVersion('0.4.0-beta.0').supported, true)
  assert.equal(classifyDshVersion('0.4.0-beta.0').verified, false)
  assert.equal(classifyDshVersion('0.4.0-alpha.0').supported, false)
  assert.equal(classifyDshVersion('0.4.1').supported, false)
  assert.equal(classifyDshVersion('0.3.9').supported, false)
  assert.equal(classifyDshVersion(undefined).supported, false)
})

test('applyForVersion registers the listener only inside the line', () => {
  const listeners = []
  const warnings = []
  const ctx = {
    logger: { warn: message => warnings.push(message) },
    on: (name, handler) => { listeners.push({ name, handler }) },
    im: { sessions: {} },
  }
  assert.equal(applyForVersion(ctx, '0.4.0-alpha.1'), true)
  assert.equal(listeners.length, 1)
  assert.equal(listeners[0].name, 'im/message')
  assert.equal(applyForVersion(ctx, '0.4.1'), false)
  assert.equal(listeners.length, 1)
  assert.match(warnings.at(-1), /plugin remains inert/u)
})

test('plugin module uses the default object form', () => {
  assert.equal(plugin.name, 'dsh-im-thread-sessions')
  assert.deepEqual(plugin.inject, ['im'])
  assert.equal(typeof plugin.apply, 'function')
})
