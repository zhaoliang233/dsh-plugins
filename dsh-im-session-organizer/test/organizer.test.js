import assert from 'node:assert/strict'
import test from 'node:test'
import {
  attachToWorkspace,
  createImSessionOrganizer,
  hostedImRecord,
  PLUGIN_NAME,
  textFromImContent,
  titleFromImContent,
  titleFromText,
  TITLE_MAX_BYTES,
  TITLE_MAX_BYTES_PROVIDER,
  TITLE_MAX_WORDS,
  validateProviderTitle,
} from '../lib/organizer.js'

function imContent(text, extra = '') {
  return [{
    type: 'text',
    text: `<im-chat key="lark:cli_x|oc_group#om_root" source="src" type="thread" />\n`
      + `<im-message seq="1" from="ou_user" time="19:22"${extra}>${text}</im-message>`,
  }]
}

function createRegistry(entries) {
  const entities = entries.map(entry => ({
    id: entry.id,
    title: entry.title ?? entry.id,
    path: entry.path,
    sessionIds: [...(entry.sessionIds ?? [])],
    accounts(sessionId) { return this.sessionIds.includes(sessionId) },
    async attachSession(sessionId) {
      if (this.sessionIds.includes(sessionId)) return
      const owner = registry.resolveBySession(sessionId)
      if (owner !== undefined && owner !== this) throw new Error('owned by another workspace')
      this.sessionIds.unshift(sessionId)
    },
  }))
  const registry = {
    entities,
    list: () => entities,
    resolveBySession: sessionId => entities.find(entity => entity.sessionIds.includes(sessionId)),
    findByMainDirectory: async path => entities.filter(entity => entity.path === path),
  }
  return registry
}

function createSession({ id, cwd, events = [] }) {
  const list = [...events]
  const session = {
    id,
    header: { cwd },
    requestHeaderConfig: undefined,
    events: list,
    appended: [],
    requestHeader() {
      return session.requestHeaderConfig === undefined ? undefined : { config: session.requestHeaderConfig }
    },
    append(type, data) {
      const event = { type, seq: list.length, time: Date.now(), data }
      list.push(event)
      session.appended.push(event)
      return [event]
    },
    async readEvents() {
      return [...list]
    },
  }
  return session
}

function createProvider({ automatic = 'all-prompts', titles = [], fail = false } = {}) {
  const calls = []
  const provider = {
    id: 'fake-title-provider',
    automatic,
    async generate(request) {
      calls.push(request)
      // 模拟真实 provider：它会向传入的 session 追加标题请求事件。
      request.session?.append?.('session/title-llm-request', {
        titleProvider: provider.id,
        messageSeqs: request.messages.map(message => message.seq),
      })
      if (fail) throw new Error('title model unavailable')
      const title = titles[calls.length - 1] ?? `LLM 标题 ${calls.length}`
      return {
        title,
        messageSeqs: request.messages.map(message => message.seq),
        model: { provider: 'title-provider', model: 'title-model' },
      }
    },
  }
  return { provider, calls }
}

function createHarness({
  workspaces = [],
  records = [],
  live = [],
  titles = true,
  provider,
  boundary = 'start',
} = {}) {
  const registry = createRegistry(workspaces)
  const hosted = new Map(records.map(record => [record.sessionId, record]))
  const liveSessions = new Map(live.map(session => [session.id, session]))
  const titleService = titles
    ? {
        registration: provider === undefined ? undefined : { provider },
        get(session) {
          const event = session.events.findLast(item => item.type === 'session/title')
          if (event === undefined) return undefined
          return { title: event.data.title, source: event.data.source, messageSeqs: event.data.messageSeqs }
        },
      }
    : undefined
  const logs = { info: [], warn: [], debug: [] }
  const im = {
    sessions: {
      hosted: sessionId => hosted.get(sessionId),
      list: () => [...hosted.values()],
    },
  }
  const ctx = {
    im,
    logger: {
      info: message => logs.info.push(message),
      warn: message => logs.warn.push(message),
      debug: message => logs.debug.push(message),
    },
    sessions: {
      get: sessionId => liveSessions.get(sessionId),
      list: () => [...liveSessions.values()],
    },
    get(name) {
      if (name === 'workspaceRegistry') return registry
      if (name === 'sessionTitle') return titleService
      if (name === 'sessions') return ctx.sessions
      if (name === 'agents') {
        return {
          turnBoundaryOf: () => ({ lastStepBoundary: boundary === null ? null : { kind: boundary, seq: 0 } }),
        }
      }
      return undefined
    },
  }
  const organizer = createImSessionOrganizer(ctx)
  return { ctx, registry, hosted, liveSessions, logs, organizer, titleService }
}

const settle = () => new Promise(resolve => setImmediate(resolve))
const settleTwice = async () => { await settle(); await settle() }

function recordImMessage(session, text) {
  const event = {
    type: 'user/message',
    seq: session.events.length,
    data: { source: { kind: 'im' }, content: imContent(text) },
  }
  session.events.push(event)
  return event
}

test('extracts the IM message body as a title and drops routing shells and mentions', () => {
  assert.equal(PLUGIN_NAME, 'dsh-im-session-organizer')
  assert.equal(TITLE_MAX_WORDS, 5)
  assert.equal(TITLE_MAX_BYTES, 40)
  assert.equal(
    textFromImContent(imContent('@Sue-DSH 帮我看下订单导出失败的问题 &amp; 日志')),
    '帮我看下订单导出失败的问题 & 日志',
  )
  assert.equal(titleFromImContent(imContent('@Sue-DSH 帮我看下订单导出失败的问题')), '帮我看下订单导出失败的问题')
  assert.equal(titleFromImContent(imContent('one two three four five six')), 'one two three four five')
  assert.equal(titleFromImContent(imContent('')), '')
  assert.equal(titleFromImContent(imContent('<at id="1">Alice</at> 看一下这个报错')), 'Alice 看一下这个报错')
  assert.equal(titleFromText('a'.repeat(60)).length, 40)
})

test('truncates a long CJK title by UTF-8 bytes without splitting code points', () => {
  const title = titleFromText('一二三四五六七八九十十一十二十三十四十五')
  assert.ok(Buffer.byteLength(title, 'utf8') <= TITLE_MAX_BYTES)
  assert.equal([...title].length, 13)
  assert.ok('一二三四五六七八九十十一十二十三'.startsWith(title))
})

test('hostedImRecord only accepts the exact current generation, not subagents', () => {
  const im = { sessions: { hosted: id => (id === 'im-current' ? { sessionId: 'im-current' } : undefined) } }
  assert.deepEqual(hostedImRecord(im, 'im-current'), { sessionId: 'im-current' })
  assert.equal(hostedImRecord(im, 'subagent-1'), undefined)
  assert.equal(hostedImRecord(undefined, 'im-current'), undefined)
})

test('attachToWorkspace matches the exact main directory and respects existing ownership', async () => {
  const registry = createRegistry([
    { id: 'ws-root', path: '/repo' },
    { id: 'ws-sub', path: '/repo/sub' },
    { id: 'ws-root-2', path: '/repo' },
  ])
  const cwd = '/repo'
  assert.deepEqual(
    { attached: (await attachToWorkspace(registry, 's1', cwd)).attached, id: registry.resolveBySession('s1').id },
    { attached: true, id: 'ws-root' },
  )
  const again = await attachToWorkspace(registry, 's1', cwd)
  assert.equal(again.attached, false)
  assert.equal(again.reason, 'already-owned')
  registry.entities[1].sessionIds.push('s2')
  assert.equal((await attachToWorkspace(registry, 's2', '/repo/sub')).reason, 'already-owned')
  assert.equal((await attachToWorkspace(registry, 's3', '/elsewhere')).reason, 'no-workspace')
  assert.equal((await attachToWorkspace(registry, 's4', '')).reason, 'no-cwd')
  assert.equal((await attachToWorkspace(undefined, 's5', cwd)).reason, 'unavailable')
  assert.equal((await attachToWorkspace(registry, 's6', '/repo')).workspace.path, '/repo')
})

test('an IM user message attaches the hosted session and titles it once', async () => {
  const session = createSession({ id: 'im-1', cwd: '/repo' })
  const harness = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [{ key: 'im:thread:x', sessionId: 'im-1', composition: { cwd: '/repo' } }],
    live: [session],
  })
  const event = { type: 'user/message', seq: 1, data: { source: { kind: 'im' }, content: imContent('@Sue-DSH 帮我检查部署脚本') } }
  harness.organizer.onSessionEvent(session, event)
  await settle()
  assert.deepEqual(harness.registry.entities[0].sessionIds, ['im-1'])
  assert.equal(session.appended.length, 1)
  assert.deepEqual(session.appended[0].data, {
    title: '帮我检查部署脚本',
    messageSeqs: [],
    source: { kind: 'user' },
  })
  harness.organizer.onSessionEvent(session, {
    type: 'user/message',
    seq: 5,
    data: { source: { kind: 'im' }, content: imContent('第二条消息') },
  })
  await settle()
  assert.equal(session.appended.length, 1)
})

test('non-IM messages, unhosted sessions, and existing titles are left alone', async () => {
  const plain = createSession({ id: 'plain', cwd: '/repo' })
  const harness = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [{ key: 'im:thread:x', sessionId: 'im-1', composition: { cwd: '/repo' } }],
    live: [plain],
  })
  harness.organizer.onSessionEvent(plain, {
    type: 'user/message',
    seq: 1,
    data: { source: { kind: 'im' }, content: imContent('未托管') },
  })
  await settle()
  assert.equal(plain.appended.length, 0)

  const hostOnly = createSession({ id: 'im-1', cwd: '/repo' })
  harness.liveSessions.set('im-1', hostOnly)
  harness.organizer.onSessionEvent(hostOnly, {
    type: 'user/message',
    seq: 1,
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: '普通消息' }] },
  })
  await settle()
  assert.equal(hostOnly.appended.length, 0)

  const titled = createSession({
    id: 'im-2',
    cwd: '/repo',
    events: [{ type: 'session/title', seq: 0, data: { title: '用户自己改的名字', messageSeqs: [], source: { kind: 'user' } } }],
  })
  harness.hosted.set('im-2', { key: 'im:thread:y', sessionId: 'im-2', composition: { cwd: '/repo' } })
  harness.liveSessions.set('im-2', titled)
  harness.organizer.onSessionEvent(titled, {
    type: 'user/message',
    seq: 1,
    data: { source: { kind: 'im' }, content: imContent('新消息') },
  })
  await settle()
  assert.equal(titled.appended.length, 0)
  assert.deepEqual(harness.registry.entities[0].sessionIds, ['im-2'])
})

test('opening or resuming an IM session only attaches it and never rewrites titles from history', async () => {
  const titled = createSession({
    id: 'im-old',
    cwd: '/repo',
    events: [
      { type: 'user/message', seq: 0, data: { source: { kind: 'im' }, content: imContent('@Sue-DSH 历史第一句话') } },
      { type: 'session/title', seq: 1, data: { title: '已存在标题', messageSeqs: [], source: { kind: 'user' } } },
    ],
  })
  const harness = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [{ key: 'im:thread:z', sessionId: 'im-old', composition: { cwd: '/repo' } }],
    live: [titled],
  })
  await harness.organizer.onSessionCreated(titled)
  assert.deepEqual(harness.registry.entities[0].sessionIds, ['im-old'])
  assert.equal(titled.appended.length, 0)

  const untitled = createSession({
    id: 'im-untitled',
    cwd: '/repo',
    events: [
      { type: 'user/message', seq: 0, data: { source: { kind: 'im' }, content: imContent('历史第一句话') } },
    ],
  })
  harness.hosted.set('im-untitled', { key: 'im:thread:r', sessionId: 'im-untitled', composition: { cwd: '/repo' } })
  harness.liveSessions.set('im-untitled', untitled)
  await harness.organizer.onSessionCreated(untitled)
  assert.equal(untitled.appended.length, 0)
})

test('reconcileExisting attaches stored records by their composition cwd and leaves titles alone', async () => {
  const liveSession = createSession({
    id: 'im-live',
    cwd: '/repo',
    events: [{ type: 'user/message', seq: 0, data: { source: { kind: 'im' }, content: imContent('在线会话') } }],
  })
  const harness = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [
      { key: 'a', sessionId: 'im-live', composition: { cwd: '/repo' } },
      { key: 'b', sessionId: 'im-cold', composition: { cwd: '/repo' } },
      { key: 'c', sessionId: 'im-other', composition: { cwd: '/other' } },
    ],
    live: [liveSession],
  })
  await harness.organizer.reconcileExisting()
  assert.ok(harness.registry.entities[0].sessionIds.includes('im-live'))
  assert.equal(liveSession.appended.length, 0)
})

test('works without the sessionTitle service and stops after dispose', async () => {
  const session = createSession({ id: 'im-1', cwd: '/repo' })
  const harness = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [{ key: 'im:thread:x', sessionId: 'im-1', composition: { cwd: '/repo' } }],
    live: [session],
    titles: false,
  })
  harness.organizer.onSessionEvent(session, {
    type: 'user/message',
    seq: 1,
    data: { source: { kind: 'im' }, content: imContent('没有标题服务也能命名') },
  })
  await settle()
  assert.equal(session.appended.length, 1)
  assert.equal(session.appended[0].data.title, '没有标题服务也能命名')

  harness.organizer.dispose()
  const second = createSession({ id: 'im-2', cwd: '/repo' })
  harness.hosted.set('im-2', { key: 'im:thread:y', sessionId: 'im-2', composition: { cwd: '/repo' } })
  harness.liveSessions.set('im-2', second)
  harness.organizer.onSessionEvent(second, {
    type: 'user/message',
    seq: 1,
    data: { source: { kind: 'im' }, content: imContent('卸载后不再处理') },
  })
  await settle()
  assert.equal(second.appended.length, 0)
})

test('the first IM message gets a fallback title, then the registered title model names it', async () => {
  const { provider, calls } = createProvider({ titles: ['部署脚本检查'] })
  const session = createSession({ id: 'im-1', cwd: '/repo' })
  session.requestHeaderConfig = { provider: 'main-provider', model: 'main-model' }
  const harness = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [{ key: 'im:thread:x', sessionId: 'im-1', composition: { cwd: '/repo' } }],
    live: [session],
    provider,
  })
  const first = recordImMessage(session, '@Sue-DSH 帮我检查部署脚本')
  harness.organizer.onSessionEvent(session, first)
  await settle()
  assert.equal(session.appended.length, 1)
  assert.equal(session.appended[0].data.title, '帮我检查部署脚本')
  assert.equal(session.appended[0].data.source.kind, 'user')
  assert.deepEqual(session.appended[0].data.messageSeqs, [])
  assert.equal(calls.length, 0)

  harness.organizer.onSessionEvent(session, {
    type: 'request/header',
    seq: 2,
    data: { header: { config: { provider: 'main-provider', model: 'main-model' } } },
  })
  await settleTwice()
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].messages, [{ seq: first.seq, text: '帮我检查部署脚本' }])
  assert.deepEqual(calls[0].route, { provider: 'main-provider', model: 'main-model' })
  assert.equal(calls[0].currentTitle.source.kind, 'user')
  assert.ok(calls[0].signal instanceof AbortSignal)
  assert.equal(session.appended.length, 2)
  assert.deepEqual(session.appended[1].data, {
    title: '部署脚本检查',
    messageSeqs: [],
    source: { kind: 'user' },
  })
  assert.equal(session.appended.some(event => event.type === 'session/title-llm-request'), false)
})

test('later IM messages never re-run the title provider or rename the session', async () => {
  const { provider, calls } = createProvider({ titles: ['部署脚本检查', '不该出现的标题'] })
  const session = createSession({ id: 'im-1', cwd: '/repo' })
  session.requestHeaderConfig = { provider: 'main-provider', model: 'main-model' }
  const harness = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [{ key: 'im:thread:x', sessionId: 'im-1', composition: { cwd: '/repo' } }],
    live: [session],
    provider,
  })
  const first = recordImMessage(session, '帮我检查部署脚本')
  harness.organizer.onSessionEvent(session, first)
  await settle()
  harness.organizer.onSessionEvent(session, {
    type: 'request/header',
    seq: session.events.length,
    data: { header: { config: { provider: 'main-provider', model: 'main-model' } } },
  })
  await settleTwice()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].currentTitle.source.kind, 'user')

  const second = recordImMessage(session, '改看一下支付回调')
  harness.organizer.onSessionEvent(session, second)
  await settle()
  harness.organizer.onMainRequest({ sessionId: 'im-1', provider: 'main-provider', model: 'main-model' })
  await settleTwice()
  assert.equal(calls.length, 1)
  assert.equal(session.events.filter(event => event.type === 'session/title').at(-1).data.title, '部署脚本检查')
  assert.equal(session.events.filter(event => event.type === 'session/title').length, 2)
  assert.ok(session.events.filter(event => event.type === 'session/title')
    .every(event => event.data.source.kind === 'user' && event.data.messageSeqs.length === 0))
  assert.equal(session.events.some(event => event.type === 'session/title-llm-request'), false)

  harness.organizer.onMainRequest({ sessionId: 'im-1', provider: 'main-provider', model: 'main-model', purpose: 'session-title' })
  harness.organizer.onMainRequest({ sessionId: 'im-1', provider: 'other', model: 'other' })
  await settle()
  assert.equal(calls.length, 1)
})

test('a manual rename after the fallback title cancels the pending model naming', async () => {
  const { provider, calls } = createProvider({ titles: ['不该出现的标题'] })
  const session = createSession({ id: 'im-1', cwd: '/repo' })
  session.requestHeaderConfig = { provider: 'main-provider', model: 'main-model' }
  const harness = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [{ key: 'im:thread:x', sessionId: 'im-1', composition: { cwd: '/repo' } }],
    live: [session],
    provider,
  })
  const message = recordImMessage(session, '帮我检查部署脚本')
  harness.organizer.onSessionEvent(session, message)
  await settle()
  const manual = { type: 'session/title', seq: session.events.length, data: { title: '用户手动改的标题', messageSeqs: [], source: { kind: 'user' } } }
  session.events.push(manual)
  harness.organizer.onSessionEvent(session, manual)
  harness.organizer.onSessionEvent(session, {
    type: 'request/header',
    seq: session.events.length,
    data: { header: { config: { provider: 'main-provider', model: 'main-model' } } },
  })
  await settleTwice()
  assert.equal(calls.length, 0)
  assert.equal(session.events.filter(event => event.type === 'session/title').at(-1).data.title, '用户手动改的标题')
})

test('a first-prompt title provider names the first IM message but does not refresh on later messages', async () => {
  const { provider, calls } = createProvider({ automatic: 'first-prompt', titles: ['部署脚本检查'] })
  const session = createSession({ id: 'im-1', cwd: '/repo' })
  session.requestHeaderConfig = { provider: 'main-provider', model: 'main-model' }
  const harness = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [{ key: 'im:thread:x', sessionId: 'im-1', composition: { cwd: '/repo' } }],
    live: [session],
    provider,
  })
  const first = recordImMessage(session, '帮我检查部署脚本')
  harness.organizer.onSessionEvent(session, first)
  await settle()
  harness.organizer.onSessionEvent(session, {
    type: 'request/header',
    seq: session.events.length,
    data: { header: { config: { provider: 'main-provider', model: 'main-model' } } },
  })
  await settleTwice()
  assert.equal(calls.length, 1)
  const second = recordImMessage(session, '再看另一个问题')
  harness.organizer.onSessionEvent(session, second)
  await settle()
  harness.organizer.onMainRequest({ sessionId: 'im-1', provider: 'main-provider', model: 'main-model' })
  await settleTwice()
  assert.equal(calls.length, 1)
})

test('user-pinned titles are never replaced and provider failures keep the fallback title', async () => {
  const pinned = createSession({
    id: 'im-pinned',
    cwd: '/repo',
    events: [{ type: 'session/title', seq: 0, data: { title: '固定标题', messageSeqs: [], source: { kind: 'user' } } }],
  })
  const fail = createProvider({ fail: true })
  const harness = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [
      { key: 'im:thread:p', sessionId: 'im-pinned', composition: { cwd: '/repo' } },
      { key: 'im:thread:f', sessionId: 'im-fail', composition: { cwd: '/repo' } },
    ],
    live: [pinned],
    provider: fail.provider,
  })
  harness.organizer.onSessionEvent(pinned, {
    type: 'user/message',
    seq: 1,
    data: { source: { kind: 'im' }, content: imContent('不该改名') },
  })
  await settle()
  harness.organizer.onMainRequest({ sessionId: 'im-pinned', provider: 'main-provider', model: 'main-model' })
  await settleTwice()
  assert.equal(fail.calls.length, 0)
  assert.equal(pinned.appended.length, 0)

  const failing = createSession({ id: 'im-fail', cwd: '/repo' })
  failing.requestHeaderConfig = { provider: 'main-provider', model: 'main-model' }
  harness.liveSessions.set('im-fail', failing)
  const failingMessage = recordImMessage(failing, '模型失败也要有兜底标题')
  harness.organizer.onSessionEvent(failing, failingMessage)
  await settle()
  harness.organizer.onSessionEvent(failing, {
    type: 'request/header',
    seq: failing.events.length,
    data: { header: { config: { provider: 'main-provider', model: 'main-model' } } },
  })
  await settleTwice()
  assert.equal(failing.appended.length, 1)
  assert.equal(failing.appended[0].data.title, '模型失败也要有兜底标题')
  assert.equal(failing.appended[0].data.source.kind, 'user')
  assert.deepEqual(failing.appended[0].data.messageSeqs, [])
  assert.ok(harness.logs.warn.some(message => message.includes('automatic title generation failed')))
})

test('an old untitled IM session is named only when it receives a new IM message', async () => {
  const { provider, calls } = createProvider({ titles: ['历史会话标题'] })
  const session = createSession({
    id: 'im-old',
    cwd: '/repo',
    events: [
      { type: 'user/message', seq: 0, data: { source: { kind: 'im' }, content: imContent('历史第一句话') } },
    ],
  })
  session.requestHeaderConfig = { provider: 'main-provider', model: 'main-model' }
  const harness = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [{ key: 'im:thread:o', sessionId: 'im-old', composition: { cwd: '/repo' } }],
    live: [session],
    provider,
  })
  await harness.organizer.onSessionCreated(session)
  await settleTwice()
  assert.equal(calls.length, 0)
  assert.equal(session.appended.length, 0)

  const next = recordImMessage(session, '新的问题')
  harness.organizer.onSessionEvent(session, next)
  await settleTwice()
  assert.equal(session.appended.length, 1)
  assert.equal(session.appended[0].data.title, '新的问题')
  assert.equal(session.appended[0].data.source.kind, 'user')
  assert.deepEqual(session.appended[0].data.messageSeqs, [])
})

test('validateProviderTitle rejects invalid provider output', () => {
  const messages = [{ seq: 1, text: 'a' }, { seq: 3, text: 'b' }]
  assert.deepEqual(validateProviderTitle({ title: ' 好标题 ', messageSeqs: [1, 3] }, messages), {
    title: '好标题',
    messageSeqs: [1, 3],
  })
  assert.equal(validateProviderTitle({ title: 'x'.repeat(200), messageSeqs: [1] }, messages).title.length, TITLE_MAX_BYTES_PROVIDER)
  assert.throws(() => validateProviderTitle({ title: '', messageSeqs: [1] }, messages), /empty title/u)
  assert.throws(() => validateProviderTitle({ title: 'ok', messageSeqs: [3, 1] }, messages), /ordered seqs/u)
  assert.throws(() => validateProviderTitle({ title: 'ok', messageSeqs: [2] }, messages), /ordered seqs/u)
})

test('after a restart, a plugin-written title is treated as a manual title and is no longer refreshed', async () => {
  const { provider, calls } = createProvider({ titles: ['首次模型标题', '不该出现的标题'] })
  const session = createSession({ id: 'im-1', cwd: '/repo' })
  session.requestHeaderConfig = { provider: 'main-provider', model: 'main-model' }
  const first = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [{ key: 'im:thread:x', sessionId: 'im-1', composition: { cwd: '/repo' } }],
    live: [session],
    provider,
  })
  const message = recordImMessage(session, '帮我检查部署脚本')
  first.organizer.onSessionEvent(session, message)
  await settle()
  first.organizer.onSessionEvent(session, {
    type: 'request/header',
    seq: session.events.length,
    data: { header: { config: { provider: 'main-provider', model: 'main-model' } } },
  })
  await settleTwice()
  assert.equal(calls.length, 1)
  assert.equal(session.events.filter(event => event.type === 'session/title').at(-1).data.title, '首次模型标题')

  // 模拟重启：新会话对象、新 organizer，只有磁盘上的会话日志（标题来源是 user）。
  const resumeEvents = session.events.map(event => ({ ...event, data: JSON.parse(JSON.stringify(event.data)) }))
  const resumed = createSession({ id: 'im-1', cwd: '/repo', events: resumeEvents })
  resumed.requestHeaderConfig = { provider: 'main-provider', model: 'main-model' }
  const second = createHarness({
    workspaces: [{ id: 'ws-repo', path: '/repo' }],
    records: [{ key: 'im:thread:x', sessionId: 'im-1', composition: { cwd: '/repo' } }],
    live: [resumed],
    provider,
  })
  await second.organizer.onSessionCreated(resumed)
  await settleTwice()
  assert.equal(calls.length, 1)
  const next = recordImMessage(resumed, '继续看支付回调')
  second.organizer.onSessionEvent(resumed, next)
  await settle()
  second.organizer.onMainRequest({ sessionId: 'im-1', provider: 'main-provider', model: 'main-model' })
  await settleTwice()
  assert.equal(calls.length, 1)
  assert.equal(resumed.events.filter(event => event.type === 'session/title').at(-1).data.title, '首次模型标题')
})
