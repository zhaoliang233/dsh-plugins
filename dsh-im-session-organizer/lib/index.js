import { readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createImSessionOrganizer, PLUGIN_NAME } from './organizer.js'

export {
  attachToWorkspace,
  hostedImRecord,
  PLUGIN_NAME,
  TITLE_MAX_BYTES,
  TITLE_MAX_WORDS,
  textFromImContent,
  titleFromImContent,
  titleFromText,
} from './organizer.js'

export const inject = ['im']
/** 兼容发布线。与 `package.json#dshCompatibility.range` / `engines.dsh` / `install.sh` 同源。 */
export const DSH_COMPATIBILITY_RANGE = '>=0.4.0-alpha.1 <0.4.1'
/** 发布线本体；兼容线只覆盖这一个 patch 系列。 */
export const DSH_RELEASE_LINE = '0.4.0'
/** 兼容线下界：更低 channel 或更小序列号的 prerelease 低于下界，判为不支持。 */
export const DSH_RELEASE_FLOOR = { channel: 'alpha', sequence: 1 }
/** prerelease channel 的先后顺序；下标即优先级。 */
export const PRERELEASE_CHANNELS = ['alpha', 'beta', 'rc']
/** 逐版本核对过的版本；与 package.json / install.sh 同源，由 manifest 测试守卫。 */
export const VERIFIED_DSH_VERSIONS = ['0.4.0-rc.1']

export function classifyDshVersion(version) {
  if (typeof version !== 'string') return { supported: false, verified: false }
  const normalized = version.split('+', 1)[0]
  const verified = VERIFIED_DSH_VERSIONS.includes(normalized)
  if (normalized === DSH_RELEASE_LINE) return { supported: true, verified, normalized }
  const prerelease = new RegExp(
    `^${DSH_RELEASE_LINE.replace(/\./gu, '\\.')}-(alpha|beta|rc)\\.(0|[1-9]\\d*)$`, 'u',
  ).exec(normalized)
  if (prerelease === null) return { supported: false, verified: false, normalized }
  const rank = PRERELEASE_CHANNELS.indexOf(prerelease[1])
  const floorRank = PRERELEASE_CHANNELS.indexOf(DSH_RELEASE_FLOOR.channel)
  const supported =
    rank > floorRank || (rank === floorRank && Number(prerelease[2]) >= DSH_RELEASE_FLOOR.sequence)
  return { supported, verified: supported && verified, normalized }
}

export function readDshPackage(entryPath = process.argv[1]) {
  if (typeof entryPath !== 'string' || entryPath.trim() === '') {
    throw new Error('cannot locate the DSH CLI entry path')
  }
  let directory = dirname(realpathSync(entryPath))
  for (let depth = 0; depth < 4; depth += 1) {
    const manifestPath = join(directory, 'package.json')
    try {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (manifest?.name === '@deepseek-ai/dsh') {
        if (typeof manifest.version !== 'string' || manifest.version.trim() === '') {
          throw new Error('@deepseek-ai/dsh package.json has no version')
        }
        return { name: manifest.name, version: manifest.version }
      }
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error(`cannot parse ${manifestPath}: ${error.message}`)
      if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') throw error
    }
    const parent = dirname(directory)
    if (parent === directory) break
    directory = parent
  }
  throw new Error('cannot locate @deepseek-ai/dsh/package.json from the DSH CLI entry')
}

export function applyForVersion(ctx, version, config = {}) {
  const compatibility = classifyDshVersion(version)
  if (!compatibility.supported) {
    ctx?.logger?.warn?.(`${PLUGIN_NAME}: DSH ${version} is outside ${DSH_COMPATIBILITY_RANGE}; plugin remains inert`)
    return false
  }
  if (!compatibility.verified) {
    ctx?.logger?.warn?.(`${PLUGIN_NAME}: DSH ${version} is inside ${DSH_COMPATIBILITY_RANGE} but is not individually verified`)
  }
  const organizer = createImSessionOrganizer(ctx)
  ctx.on('session/created', session => organizer.onSessionCreated(session))
  ctx.on('session/event', (session, event) => organizer.onSessionEvent(session, event))
  ctx.on('session/disposed', session => organizer.onSessionDisposed(session))
  ctx.on('llm/stream', (options, next) => {
    organizer.onMainRequest(options)
    return next()
  }, { global: true, prepend: true })
  ctx.effect?.(() => () => organizer.dispose(), 'im-session-organizer')
  void organizer.reconcileExisting()
  // workspaceRegistry 初始化为异步：apply 时它可能尚未 ACTIVE，等它就绪后再补一次归组。
  ctx.inject(['workspaceRegistry'], () => {
    void organizer.reconcileWorkspaces()
  })
  return true
}

export function apply(ctx, config = {}) {
  let manifest
  try {
    manifest = readDshPackage(process.argv[1])
  } catch (error) {
    ctx?.logger?.error?.(`${PLUGIN_NAME}: cannot verify the running DSH package; plugin remains inert: ${error instanceof Error ? error.message : String(error)}`)
    return
  }
  return applyForVersion(ctx, manifest.version, config)
}

export default {
  name: PLUGIN_NAME,
  inject,
  apply,
}
