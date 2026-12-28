import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chatHeader,
  COMPOSITION_RESET_REASON,
  compositionOf,
  createThreadRouter,
  isThreadChat,
  PLUGIN_NAME,
  SESSION_OWNER,
  sessionKeyForThread,
} from '../lib/router.js'

const dispatch = {
  agentPreset: 'remote-ops',
  provider: 'deepseek-by-louhu',
  model: 'deepseek-flash',
  cwd: '/Users/zhaoliang/Documents/dragonpassCode',
  output: 'none',
  delivery: 'steer',
  prompt: '',
}

const threadChat = {
  key: 'lark:cli_x|oc_group#om_root',
  bot: 'lark:cli_x',
  ref: {
    id: 'oc_group#om_root',
    type: 'thread',
    parent: { id: 'oc_group', type: 'topic' },
    rootMessageId: 'om_root',
  },
  parent: 'lark:cli_x|oc_group',
  rootMessage: 'lark:cli_x|om_root',
  source: 'im-connector:bot-1',
}

function createHarness({ existing = [] } = {}) {
  const records = new Map(existing.map((record) => [record.key, record]))
  const calls = { ensure: [], reset: [], deliver: [], next: 0, deliveredTo: [] }
  const prior = new Map()
  const im = {
    sessions: {
      get: (key) => records.get(key),
      reset: async (key, reason, options) => {
        calls.reset.push({ key, reason, options })
        records.delete(key)
        return undefined
      },
      ensure: async (spec) => {
        calls.ensure.push(spec)
        const record = {
          ...spec,
          sessionId: `im-test-${records.size + 1}`,
          generation: 0,
          createdAt: 1,
          lastActiveAt: 1,
        }
        records.set(spec.key, record)
        return record
      },
      deliveredTo: (key, deliveryId) => {
        calls.deliveredTo.push({ key, deliveryId })
        return prior.get(`${key}\0${deliveryId}`)
      },
    },
  }
  const ctx = { im }
  const router = createThreadRouter(ctx)
  const next = async () => {
    calls.next += 1
    return { kind: 'ignored' }
  }
  async function run(event) {
    const current = createEvent(event)
    const outcome = await router.handle(current, next)
    return { outcome, current }
  }
  function createEvent({
    chat = threadChat,
    message = {},
    source = {},
    onDeliver,
  } = {}) {
    const event = {
      message: {
        key: 'lark:cli_x|om_child',
        chat,
        sender: { id: 'ou_user', self: false },
        addressed: true,
        ...message,
      },
      source: {
        id: 'im-connector:bot-1',
        bot: 'lark:cli_x',
        writable: true,
        store: 'all',
        dispatch,
        ...source,
      },
      deliver: async (target, options) => {
        calls.deliver.push({ target, options })
        if (onDeliver !== undefined) await onDeliver()
      },
    }
    return event
  }
  return { calls, records, prior, run }
}

test('thread chats derive one stable session key per thread', () => {
  assert.equal(isThreadChat(threadChat), true)
  assert.equal(isThreadChat({ key: 'k', ref: { id: 'oc_1', type: 'direct' } }), false)
  assert.equal(
    sessionKeyForThread(threadChat.key),
    'im:thread:lark:cli_x|oc_group#om_root',
  )
  assert.equal(SESSION_OWNER, 'dispatcher')
  assert.equal(PLUGIN_NAME, 'dsh-im-thread-sessions')
})

test('chat header escapes attribute values and names the thread chat', () => {
  const header = chatHeader({
    key: 'lark:cli_x|oc_a&b#om_1',
    source: 'src"1',
    ref: { id: 'oc_a&b#om_1', type: 'thread' },
  })
  assert.equal(
    header,
    '<im-chat key="lark:cli_x|oc_a&amp;b#om_1" source="src&quot;1" type="thread" />',
  )
})

test('composition follows the dispatcher fields of the admitting source', () => {
  assert.deepEqual(compositionOf(dispatch), {
    agentPreset: 'remote-ops',
    provider: 'deepseek-by-louhu',
    model: 'deepseek-flash',
    cwd: '/Users/zhaoliang/Documents/dragonpassCode',
  })
  const restricted = compositionOf({ ...dispatch, restrict: { deny: ['cua_run_code'] } })
  assert.deepEqual(restricted.restrict, { deny: ['cua_run_code'] })
})

test('a thread message creates its own session and is delivered with the chat header', async () => {
  const harness = createHarness()
  const { outcome } = await harness.run({})
  assert.equal(harness.calls.next, 0)
  assert.deepEqual(harness.calls.ensure, [{
    key: 'im:thread:lark:cli_x|oc_group#om_root',
    owner: 'dispatcher',
    composition: compositionOf(dispatch),
    chat: threadChat.key,
    output: 'none',
  }])
  assert.equal(harness.calls.deliver.length, 1)
  assert.equal(harness.calls.deliver[0].target, 'im-test-1')
  assert.deepEqual(harness.calls.deliver[0].options, {
    mode: 'steer',
    media: true,
    header: '<im-chat key="lark:cli_x|oc_group#om_root" source="im-connector:bot-1" type="thread" />',
  })
  assert.deepEqual(outcome, {
    kind: 'handled',
    by: 'dsh-im-thread-sessions',
    sessions: ['im-test-1'],
  })
})

test('every topic gets its own session', async () => {
  const harness = createHarness()
  await harness.run({ message: { key: 'lark:cli_x|om_t1', chat: { ...threadChat, key: 'lark:cli_x|oc_group#om_t1' } } })
  await harness.run({ message: { key: 'lark:cli_x|om_t2', chat: { ...threadChat, key: 'lark:cli_x|oc_group#om_t2' } } })
  assert.deepEqual(harness.calls.ensure.map((spec) => spec.key), [
    'im:thread:lark:cli_x|oc_group#om_t1',
    'im:thread:lark:cli_x|oc_group#om_t2',
  ])
  assert.deepEqual(harness.calls.deliver.map((call) => call.target), ['im-test-1', 'im-test-2'])
})

test('non-thread messages, non-addressed messages, own messages and sources without dispatch fall through', async () => {
  const directChat = {
    key: 'lark:cli_x|oc_direct',
    bot: 'lark:cli_x',
    ref: { id: 'oc_direct', type: 'direct' },
    source: 'im-connector:bot-1',
  }
  const cases = [
    { chat: directChat },
    { message: { addressed: false } },
    { message: { sender: { id: 'ou_bot', self: true } } },
    { source: { dispatch: undefined } },
  ]
  for (const input of cases) {
    const harness = createHarness()
    const { outcome } = await harness.run(input)
    assert.equal(harness.calls.next, 1, JSON.stringify(input))
    assert.equal(harness.calls.ensure.length, 0, JSON.stringify(input))
    assert.deepEqual(outcome, { kind: 'ignored' })
  }
})

test('a changed composition resets the thread session before re-ensuring it', async () => {
  const key = 'im:thread:lark:cli_x|oc_group#om_root'
  const harness = createHarness({
    existing: [{
      key,
      owner: 'dispatcher',
      composition: { ...compositionOf(dispatch), model: 'old-model' },
      chat: threadChat.key,
      output: 'none',
      sessionId: 'im-old',
      generation: 3,
    }],
  })
  await harness.run({})
  assert.deepEqual(harness.calls.reset, [{
    key,
    reason: COMPOSITION_RESET_REASON,
    options: { expectedGeneration: 3 },
  }])
  assert.equal(harness.calls.ensure.length, 1)
  assert.equal(harness.calls.ensure[0].composition.model, dispatch.model)
})

test('a redelivered message resolves to the session that already received it', async () => {
  const harness = createHarness()
  harness.prior.set(`im:thread:lark:cli_x|oc_group#om_root\0lark:cli_x|om_child`, 'im-older')
  const { outcome } = await harness.run({})
  assert.equal(harness.calls.deliver.length, 0)
  assert.deepEqual(outcome, {
    kind: 'handled',
    by: 'dsh-im-thread-sessions',
    sessions: ['im-older'],
  })
})
