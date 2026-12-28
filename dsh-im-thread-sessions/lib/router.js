/**
 * 把话题线程子聊天里的消息路由到按话题隔离的托管会话：一条话题消息进它自己的会话，
 * 其余消息（私聊、群主时间线等）放行给后面的监听器（默认的机器人分派会话）处理。
 */
import { isDeepStrictEqual } from 'node:util'

export const PLUGIN_NAME = 'dsh-im-thread-sessions'
/** 沿用内部分派会话的 owner，使现有 `/new`、`/clear` 的默认 resettable 列表生效。 */
export const SESSION_OWNER = 'dispatcher'
export const SESSION_KEY_PREFIX = 'im:thread:'
export const COMPOSITION_RESET_REASON = 'thread-sessions:composition'

export function sessionKeyForThread(chatKey) {
  return `${SESSION_KEY_PREFIX}${chatKey}`
}

function escapeAttribute(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function chatHeader(chat) {
  return `<im-chat key="${escapeAttribute(chat.key)}" source="${escapeAttribute(String(chat.source))}" `
    + `type="${escapeAttribute(chat.ref.type)}" />`
}

export function compositionOf(dispatch) {
  return {
    agentPreset: dispatch.agentPreset,
    cwd: dispatch.cwd,
    provider: dispatch.provider,
    model: dispatch.model,
    ...dispatch.restrict === undefined ? {} : { restrict: dispatch.restrict },
  }
}

export function isThreadChat(chat) {
  return chat.ref.type === 'thread' && chat.parent !== undefined && chat.rootMessage !== undefined
}

export function createThreadRouter(ctx) {
  const sessions = ctx.im.sessions
  const bindings = new Map()

  function serialized(key, update) {
    const previous = bindings.get(key) ?? Promise.resolve()
    const next = previous.then(update)
    bindings.set(key, next.catch(() => {}))
    return next
  }

  function ensureSession(event) {
    const { message, source } = event
    const dispatch = source.dispatch
    const key = sessionKeyForThread(message.chat.key)
    const composition = compositionOf(dispatch)
    return serialized(key, async () => {
      let known = sessions.get(key)
      if (known !== undefined && !isDeepStrictEqual(known.composition, composition)) {
        await sessions.reset(key, COMPOSITION_RESET_REASON, { expectedGeneration: known.generation })
        known = sessions.get(key)
      }
      return await sessions.ensure({
        key,
        owner: SESSION_OWNER,
        composition,
        chat: message.chat.key,
        output: dispatch.output,
      })
    })
  }

  async function handle(event, next) {
    const { message, source } = event
    if (!isThreadChat(message.chat)) return await next()
    if (message.sender.self || !message.addressed) return await next()
    const dispatch = source.dispatch
    if (dispatch === undefined) return await next()
    const record = await ensureSession(event)
    const prior = sessions.deliveredTo(record.key, message.key)
    if (prior !== undefined) return { kind: 'handled', by: PLUGIN_NAME, sessions: [prior] }
    await event.deliver(record.sessionId, {
      mode: dispatch.delivery,
      media: true,
      header: chatHeader(message.chat),
    })
    return { kind: 'handled', by: PLUGIN_NAME, sessions: [record.sessionId] }
  }

  return { handle }
}
