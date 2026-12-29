/**
 * 把 IM 托管会话归入其 cwd 对应的工作区，并复用 DSH 当前的标题 provider 给 IM 会话命名：
 * 首条消息先写兜底标题；主请求路由确定后调用已注册的标题模型；后续 IM 消息继续按 provider 策略刷新。
 * 只认当前代次直接被 IM 托管的会话；已有用户标题不覆盖，子代理不处理。
 */
export const PLUGIN_NAME = 'dsh-im-session-organizer'
/** 与 DSH 内置 session-title 默认兜底参数一致：5 个词、40 字节。 */
export const TITLE_MAX_WORDS = 5
export const TITLE_MAX_BYTES = 40
/** 与 DSH 内置 session-title 默认 maxTitleBytes 一致。 */
export const TITLE_MAX_BYTES_PROVIDER = 80

const CONTROL_CHARACTER = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/gu
const DIRECTIONAL_CONTROL = /[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/gu

function decodeEntities(text) {
  const decode = (input, pattern, convert) => input.replace(pattern, (match, value) => {
    try {
      return convert(value)
    } catch {
      return match
    }
  })
  let decoded = decode(text, /&#x([0-9a-f]+);/giu, value => String.fromCodePoint(Number.parseInt(value, 16)))
  decoded = decode(decoded, /&#([0-9]+);/gu, value => String.fromCodePoint(Number(value)))
  return decoded
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&amp;/gu, '&')
}

function normalizeTitleText(input) {
  return input
    .replace(CONTROL_CHARACTER, '')
    .replace(DIRECTIONAL_CONTROL, '')
    .replace(/\s+/gu, ' ')
    .trim()
}

function truncateUtf8(input, maxBytes) {
  if (Buffer.byteLength(input, 'utf8') <= maxBytes) return input
  let used = 0
  let output = ''
  for (const character of input) {
    const bytes = Buffer.byteLength(character, 'utf8')
    if (used + bytes > maxBytes) break
    output += character
    used += bytes
  }
  return output
}

/** 从 IM 格式化后的 user/message 内容中取出正文（去掉 im-chat / im-message 外壳与开头的 @）。 */
export function textFromImContent(content) {
  const parts = Array.isArray(content) ? content : []
  const raw = parts
    .filter(part => part?.type === 'text' && typeof part.text === 'string')
    .map(part => part.text)
    .join('\n')
  const blocks = [...raw.matchAll(/<im-message\b[^>]*>([\s\S]*?)<\/im-message>/gu)].map(match => match[1])
  let text = blocks.length > 0 ? blocks.join(' ') : raw.replace(/<im-chat\b[^>]*\/>/gu, ' ')
  text = decodeEntities(text).replace(/<[^>]*>/gu, ' ')
  text = normalizeTitleText(text)
  return text.replace(/^(?:@[^\s@]+\s+)+/u, '').trim()
}

/** 与 DSH session-title 的兜底标题算法一致：取前 N 个空白分隔词，按 UTF-8 字节截断。 */
export function titleFromText(text, { maxWords = TITLE_MAX_WORDS, maxBytes = TITLE_MAX_BYTES } = {}) {
  const cleaned = normalizeTitleText(String(text ?? ''))
  if (cleaned.length === 0) return ''
  const words = cleaned.split(' ').filter(Boolean).slice(0, maxWords).join(' ')
  return truncateUtf8(words, maxBytes).trimEnd()
}

export function titleFromImContent(content, options) {
  return titleFromText(textFromImContent(content), options)
}

/** 该会话是否由 IM 直接托管（当前代次），不含子代理。 */
export function hostedImRecord(im, sessionId) {
  const sessions = im?.sessions
  if (sessions === undefined) return undefined
  if (typeof sessions.hosted === 'function') {
    const record = sessions.hosted(sessionId)
    return record?.sessionId === sessionId ? record : undefined
  }
  if (typeof sessions.get === 'function') {
    const record = sessions.get(sessionId)
    return record?.sessionId === sessionId ? record : undefined
  }
  return undefined
}

/**
 * 按主目录精确匹配把会话挂到一个工作区：只处理未归属任何工作区的会话，
 * 多个同目录工作区按侧栏顺序取第一个。失败返回原因，不抛错。
 */
export async function attachToWorkspace(registry, sessionId, cwd) {
  if (registry === undefined || registry === null) return { attached: false, reason: 'unavailable' }
  if (typeof registry.resolveBySession !== 'function' || typeof registry.findByMainDirectory !== 'function') {
    return { attached: false, reason: 'unavailable' }
  }
  const owned = registry.resolveBySession(sessionId)
  if (owned !== undefined) return { attached: false, workspace: owned, reason: 'already-owned' }
  if (typeof cwd !== 'string' || cwd.trim() === '') return { attached: false, reason: 'no-cwd' }
  let candidates
  try {
    candidates = await registry.findByMainDirectory(cwd)
  } catch (error) {
    return { attached: false, reason: 'resolve-failed', error }
  }
  if (!Array.isArray(candidates) || candidates.length === 0) return { attached: false, reason: 'no-workspace' }
  const target = candidates[0]
  try {
    await target.attachSession(sessionId)
    return { attached: true, workspace: target, reason: candidates.length > 1 ? 'multiple' : 'matched' }
  } catch (error) {
    const current = registry.resolveBySession(sessionId)
    if (current !== undefined) return { attached: false, workspace: current, reason: 'already-owned' }
    return { attached: false, reason: 'attach-failed', error }
  }
}

/** 校验标题 provider 的返回值，规则与 dsh-session-title 的 validateResult 一致。 */
export function validateProviderTitle(result, messages) {
  if (result === null || typeof result !== 'object') throw new Error('session-title provider returned an invalid result')
  if (typeof result.title !== 'string') throw new Error('session-title provider title must be a string')
  const title = truncateUtf8(normalizeTitleText(result.title), TITLE_MAX_BYTES_PROVIDER).trimEnd()
  if (title.length === 0) throw new Error('session-title provider returned an empty title')
  if (!Array.isArray(result.messageSeqs) || result.messageSeqs.length === 0) {
    throw new Error('session-title provider must identify at least one source message seq')
  }
  const order = new Map(messages.map((message, index) => [message.seq, index]))
  let previous = -1
  const messageSeqs = []
  for (const seq of result.messageSeqs) {
    if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) {
      throw new Error('session-title provider messageSeqs must be unique, ordered seqs from the request')
    }
    const index = order.get(seq)
    if (index === undefined || index <= previous) {
      throw new Error('session-title provider messageSeqs must be unique, ordered seqs from the request')
    }
    messageSeqs.push(seq)
    previous = index
  }
  let model
  if (result.model !== undefined) {
    if (result.model === null || typeof result.model !== 'object'
      || typeof result.model.provider !== 'string' || result.model.provider.length === 0
      || typeof result.model.model !== 'string' || result.model.model.length === 0) {
      throw new Error('session-title provider result model must contain non-empty provider and model strings')
    }
    model = { provider: result.model.provider, model: result.model.model }
  }
  return { title, messageSeqs, ...(model === undefined ? {} : { model }) }
}


export function createImSessionOrganizer(ctx) {
  const titled = new WeakSet()
  const states = new Map()
  let disposed = false

  function log(level, message) {
    ctx?.logger?.[level]?.(`${PLUGIN_NAME}: ${message}`)
  }

  function registry() {
    return ctx?.get?.('workspaceRegistry')
  }

  function sessionStore() {
    return ctx?.get?.('sessions') ?? ctx?.sessions
  }

  function titleService() {
    return ctx?.get?.('sessionTitle')
  }

  function isLive(session) {
    const store = sessionStore()
    return typeof store?.get !== 'function' || store.get(session.id) === session
  }

  /** 返回当前标题快照；无标题返回 undefined。无标题服务时用已见标题事件兜底为不透明快照。 */
  function currentTitle(session) {
    const service = titleService()
    if (typeof service?.get === 'function') {
      try {
        const snapshot = service.get(session)
        if (snapshot !== undefined) {
          titled.add(session)
          return snapshot
        }
        return titled.has(session) ? { title: '', source: { kind: 'unknown' } } : undefined
      } catch {
        // 服务尚未就绪时按无标题处理，后续事件会再检查。
      }
    }
    return titled.has(session) ? { title: '', source: { kind: 'unknown' } } : undefined
  }

  function stateOf(session) {
    let state = states.get(session)
    if (state === undefined) {
      state = { pending: undefined, active: undefined, fallbackTitle: undefined }
      states.set(session, state)
    }
    return state
  }

  function titleProvider() {
    const registration = titleService()?.registration
    const provider = registration?.provider
    return typeof provider?.generate === 'function' ? provider : undefined
  }

  function cancelPending(session) {
    const state = states.get(session)
    if (state === undefined) return
    state.pending = undefined
    state.active?.abort()
    state.active = undefined
  }

  async function attach(sessionId, cwd) {
    const outcome = await attachToWorkspace(registry(), sessionId, cwd)
    if (outcome.attached) log('info', `attached ${sessionId} to workspace "${outcome.workspace?.title ?? outcome.workspace?.id}"`)
    else if (outcome.reason === 'attach-failed' || outcome.reason === 'resolve-failed') log('debug', `cannot attach ${sessionId}: ${String(outcome.error)}`)
    return outcome
  }

  function ensureFallbackTitle(session, title) {
    if (disposed || title.length === 0 || !isLive(session) || currentTitle(session) !== undefined) return false
    const state = stateOf(session)
    const previous = state.fallbackTitle
    state.fallbackTitle = title
    try {
      // DSH 只允许 session/title 的 messageSeqs 引用人类 user/message；IM 消息只能写合法的 user 空引用标题。
      session.append('session/title', {
        title,
        messageSeqs: [],
        source: { kind: 'user' },
      })
      titled.add(session)
      return true
    } catch (error) {
      state.fallbackTitle = previous
      log('warn', `failed to title session ${session.id}: ${String(error)}`)
      return false
    }
  }

  function collectImMessages(events, throughSeq) {
    const messages = []
    for (const event of events) {
      if (!Number.isInteger(event?.seq) || event.seq > throughSeq) continue
      if (event.type !== 'user/message' || event.data?.source?.kind !== 'im') continue
      const text = textFromImContent(event.data.content)
      if (text.length === 0) continue
      messages.push({ seq: event.seq, text })
    }
    return messages
  }

  function startPending(session, route) {
    if (disposed) return
    const state = states.get(session)
    const pending = state?.pending
    const provider = titleProvider()
    const service = titleService()
    if (state === undefined || pending === undefined || provider === undefined || service === undefined) return
    delete state.pending
    const active = { controller: new AbortController() }
    state.active = active
    const run = async () => {
      try {
        if (disposed || active.controller.signal.aborted || !isLive(session)) return
        const events = await session.readEvents()
        if (disposed || active.controller.signal.aborted || state.active !== active || !isLive(session)) return
        const messages = collectImMessages(events, pending.throughSeq)
        if (messages.length === 0) return
        const title = service.get(session)
        const stillFallback = title === undefined
          || (title.source?.kind === 'user' && title.title === state.fallbackTitle)
        if (!stillFallback) return
        // provider.generate() 会向 request.session 追加 session/title-llm-request（引用 IM 消息），
        // 该事件无法通过 DSH 持久化校验。传一个只吞掉该审计事件的影子会话，真实会话只写合法标题。
        const shadowSession = { id: session.id, append: () => {} }
        const request = {
          session: shadowSession,
          messages,
          ...(route === undefined ? {} : { route }),
          ...(title === undefined ? {} : { currentTitle: title }),
          signal: active.controller.signal,
        }
        const result = validateProviderTitle(await provider.generate(request), messages)
        if (disposed || active.controller.signal.aborted || state.active !== active || !isLive(session)) return
        const latest = service.get(session)
        const canWrite = latest === undefined
          || (latest.source?.kind === 'user' && latest.title === state.fallbackTitle)
        if (!canWrite) return
        state.active = undefined
        session.append('session/title', { title: result.title, messageSeqs: [], source: { kind: 'user' } })
        titled.add(session)
        state.fallbackTitle = undefined
      } catch (error) {
        if (active.controller.signal.aborted || disposed) return
        log('warn', `automatic title generation failed for session ${session.id}: ${String(error)}`)
      } finally {
        if (state.active === active) state.active = undefined
      }
    }
    void run()
  }

  async function onImUserMessage(session, event) {
    if (disposed || !isLive(session)) return
    try {
      const owned = typeof registry()?.resolveBySession === 'function' ? registry().resolveBySession(session.id) : undefined
      if (owned === undefined) await attach(session.id, session.header?.cwd)
      if (disposed || !isLive(session)) return
      if (currentTitle(session) !== undefined) return
      const fallback = titleFromImContent(event.data.content)
      if (fallback.length === 0 || !ensureFallbackTitle(session, fallback)) return
      if (titleProvider() === undefined) return
      const state = stateOf(session)
      state.pending = { throughSeq: event.seq }
    } catch (error) {
      log('warn', `failed to organize session ${session.id}: ${String(error)}`)
    }
  }

  async function reconcileWorkspaces() {
    if (disposed) return
    const im = ctx?.im
    let records = []
    try {
      records = typeof im?.sessions?.list === 'function' ? im.sessions.list() : []
    } catch (error) {
      log('warn', `cannot list IM sessions: ${String(error)}`)
    }
    for (const record of records) {
      if (disposed) return
      if (typeof record?.sessionId !== 'string' || record.sessionId.length === 0) continue
      await attach(record.sessionId, record.composition?.cwd)
    }
  }

  return {
    async onSessionCreated(session) {
      if (disposed || hostedImRecord(ctx?.im, session?.id) === undefined) return
      try {
        await attach(session.id, session.header?.cwd)
      } catch (error) {
        log('warn', `failed to organize session ${session?.id}: ${String(error)}`)
      }
    },

    onSessionEvent(session, event) {
      if (disposed || event === undefined) return
      if (event.type === 'session/title') {
        titled.add(session)
        const state = states.get(session)
        if (state !== undefined && (state.pending !== undefined || state.active !== undefined)) {
          const ownFallback = event.data?.source?.kind === 'user' && event.data?.title === state.fallbackTitle
          if (!ownFallback) cancelPending(session)
        }
        return
      }
      if (event.type === 'request/header') {
        if (hostedImRecord(ctx?.im, session?.id) === undefined) return
        const state = states.get(session)
        const pending = state?.pending
        if (state === undefined || pending === undefined || pending.throughSeq >= event.seq) return
        const config = event.data?.header?.config
        if (config === undefined) return
        startPending(session, { provider: config.provider, model: config.model })
        return
      }
      if (event.type !== 'user/message' || event.data?.source?.kind !== 'im') return
      if (hostedImRecord(ctx?.im, session?.id) === undefined) return
      queueMicrotask(() => {
        void onImUserMessage(session, event)
      })
    },

    /** 主请求开始但未重新写 request/header 时（缓存 header），沿用 DSH 内置标题服务的判定补触发。 */
    onMainRequest(options) {
      if (disposed || typeof options?.sessionId !== 'string') return
      if (options.purpose !== undefined) return
      const session = sessionStore()?.get?.(options.sessionId)
      if (session === undefined || hostedImRecord(ctx?.im, session.id) === undefined) return
      const state = states.get(session)
      const pending = state?.pending
      if (state === undefined || pending === undefined) return
      const header = session.requestHeader?.()?.config
      if (header === undefined || header.provider !== options.provider || header.model !== options.model) return
      const boundary = ctx?.get?.('agents')?.turnBoundaryOf?.(session)?.lastStepBoundary
      if (boundary?.kind !== 'start') return
      startPending(session, { provider: options.provider, model: options.model })
    },

    onSessionDisposed(session) {
      cancelPending(session)
      states.delete(session)
    },

    reconcileWorkspaces,

    async reconcileExisting() {
      if (disposed) return
      await reconcileWorkspaces()
    },

    dispose() {
      disposed = true
      for (const session of states.keys()) {
        const state = states.get(session)
        state?.active?.abort()
      }
      states.clear()
    },
  }
}
