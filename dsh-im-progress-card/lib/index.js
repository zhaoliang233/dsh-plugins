import { readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { delimiter, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createProgressRenderer } from './renderer.js'

export const PLUGIN_NAME = 'dsh-im-progress-card'
export const inject = ['im']
/**
 * 兼容发布线。与 `package.json#dshCompatibility.range` / `engines.dsh` /
 * `install.sh` 的 `DSH_COMPATIBILITY_RANGE` 同源。
 */
export const DSH_COMPATIBILITY_RANGE = '>=0.4.0-alpha.1 <0.4.1'
/** 发布线本体；兼容线只覆盖这一个 patch 系列。 */
export const DSH_RELEASE_LINE = '0.4.0'
/** 兼容线下界：更低 channel 或更小序列号的 prerelease 低于下界，判为不支持。 */
export const DSH_RELEASE_FLOOR = { channel: 'alpha', sequence: 1 }
/** prerelease channel 的先后顺序；下标即优先级。 */
export const PRERELEASE_CHANNELS = ['alpha', 'beta', 'rc']
/** 逐版本核对过的版本；与 package.json / install.sh 同源，由 manifest 测试守卫。 */
export const VERIFIED_DSH_VERSIONS = ['0.4.0-alpha.1', '0.4.0-rc.1']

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

/**
 * 从 DSH 安装里加载一个 Node 包（schemastery）。宿主插件不带 @deepseek-ai/* 依赖，
 * 而 profile 条目的 schema 必须是真正的 schemastery 对象；按绝对路径动态 import，
 * 并用 pathToFileURL 转成 file:// URL（Windows 上裸绝对路径会因盘符被当成协议而失败）。
 * @param {string} dshRoot
 * @param {string} name
 * @returns {Promise<any>}
 */
export async function loadDshModule(dshRoot, name) {
  const anchor = join(dshRoot, 'package.json')
  const require = createRequire(anchor)
  const resolved = require.resolve(name)
  const imported = await import(pathToFileURL(resolved).href)
  return imported.default ?? imported
}

/** 同步定位正在运行的 DSH 安装根目录：先看 CLI 入口，再退回 PATH 上的 dsh。 */
export function locateDshRootSync(entryPath = process.argv[1]) {
  const walkUp = (start) => {
    let directory = start
    for (let depth = 0; depth < 4; depth += 1) {
      try {
        const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
        if (manifest?.name === '@deepseek-ai/dsh') return directory
      } catch {
        // 读不到/不是 JSON：继续向上
      }
      const parent = dirname(directory)
      if (parent === directory) break
      directory = parent
    }
    return undefined
  }
  if (typeof entryPath === 'string' && entryPath.trim() !== '') {
    try {
      const found = walkUp(dirname(realpathSync(entryPath)))
      if (found !== undefined) return found
    } catch {
      // 入口不存在：落到 PATH 探测
    }
  }
  const pathValue = typeof process.env.PATH === 'string' ? process.env.PATH : ''
  for (const entry of pathValue.split(delimiter)) {
    if (entry === '') continue
    try {
      const candidate = realpathSync(join(entry, 'dsh'))
      const found = walkUp(dirname(candidate))
      if (found !== undefined) return found
    } catch {
      // 该目录下没有可执行的 dsh
    }
  }
  return undefined
}

const schemastery = await (async () => {
  try {
    const root = locateDshRootSync()
    if (root === undefined) return null
    return await loadDshModule(root, '@deepseek-ai/schemastery')
  } catch {
    return null
  }
})()

/** 构造条目 schema；四个字段都声明 volatile，改配置时由 loader 就地更新运行中的 fiber。 */
export function createConfigSchema(z) {
  return z.object({
    rendererId: z.string().default('progress-card').volatile(),
    maxSteps: z.number().min(1).default(6).volatile(),
    throttleMs: z.number().min(300).default(2000).volatile(),
    tickMs: z.number().min(1000).default(5000).volatile(),
  })
}

export const Config = schemastery === null ? undefined : createConfigSchema(schemastery)

export function normalizeRendererOptions(config = {}) {
  return {
    id: typeof config.rendererId === 'string' && config.rendererId.trim() !== ''
      ? config.rendererId.trim()
      : 'progress-card',
    maxSteps: Number.isInteger(config.maxSteps) && config.maxSteps > 0 ? config.maxSteps : 6,
    throttleMs: Number.isFinite(config.throttleMs) && config.throttleMs >= 300 ? config.throttleMs : 2000,
    tickMs: Number.isFinite(config.tickMs) && config.tickMs >= 1000 ? config.tickMs : 5000,
  }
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
  const renderer = createProgressRenderer({ ctx, ...normalizeRendererOptions(config) })
  ctx.effect(() => ctx.im.outputs.register(renderer))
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
  Config,
}
