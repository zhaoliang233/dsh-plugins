import assert from 'node:assert/strict'
import test from 'node:test'
import { buildMarkdown, formatDuration, toolLabel, toolSummary } from '../lib/format.js'
import { createProgressRenderer } from '../lib/renderer.js'

const base = {
  startedAt: 1_000_000,
  updatedAt: 1_125_000,
  status: 'running',
  trigger: { text: '帮我看下订单详情页的状态判断逻辑' },
  segments: [],
}

test('运行中显示当前动作、耗时与最近步骤', () => {
  const markdown = buildMarkdown({
    ...base,
    segments: [
      { kind: 'tool', callId: '1', name: 'bash', args: JSON.stringify({ command: 'git status --short' }), status: 'done', result: '' },
      { kind: 'tool', callId: '2', name: 'grep', args: JSON.stringify({ pattern: 'wait_use', path: 'src' }), status: 'running' },
      { kind: 'text', text: '正在定位状态判断所在文件' },
    ],
  }, { final: false, maxSteps: 6, now: 1_125_000 })
  assert.match(markdown, /\*\*执行进度 · 运行中\*\*/u)
  assert.match(markdown, /已用 2 分 5 秒 · 工具调用 2 次/u)
  assert.match(markdown, /当前：搜索内容 · `「wait_use」 @ src`/u)
  assert.match(markdown, /说明：正在定位状态判断所在文件/u)
  assert.match(markdown, /✅ 运行命令 · `git status --short`/u)
  assert.match(markdown, /⏳ 搜索内容/u)
})

test('没有运行中的工具时当前显示等待下一步，不重复上一条已完成步骤', () => {
  const markdown = buildMarkdown({
    ...base,
    segments: [
      { kind: 'tool', callId: '1', name: 'bash', args: '{"command":"git status"}', status: 'done' },
      { kind: 'tool', callId: '2', name: 'cua_run_code', args: '{"description":"查找 Zealot 渠道与相关发布页面链接"}', status: 'done' },
    ],
  }, { final: false, now: 1_125_000 })
  assert.match(markdown, /当前：正在思考下一步…/u)
  assert.doesNotMatch(markdown, /当前：cua_run_code/u)
  assert.match(markdown, /✅ cua_run_code · `查找 Zealot 渠道与相关发布页面链接`/u)
  assert.equal(toolLabel('cua_run_code'), 'cua_run_code')
})

test('结束时显示用时、错误和补发回复', () => {
  const done = buildMarkdown({
    ...base,
    status: 'done',
    segments: [{ kind: 'text', text: '完成，改了两处状态映射。' }],
  }, { final: true, now: 9_999_999 })
  assert.match(done, /\*\*执行完成\*\*/u)
  assert.match(done, /用时 2 分 5 秒 · 工具调用 0 次/u)
  assert.match(done, /\*\*回复\*\*：完成，改了两处状态映射。/u)

  const error = buildMarkdown({
    ...base,
    status: 'error',
    error: '命令超时',
    segments: [],
  }, { final: true, now: 9_999_999 })
  assert.match(error, /\*\*执行出错\*\*/u)
  assert.match(error, /\*\*错误\*\*：命令超时/u)
})

test('已通过 im_reply 发布时不在卡片里重复最终文本', () => {
  const markdown = buildMarkdown({
    ...base,
    status: 'done',
    segments: [
      { kind: 'tool', callId: '1', name: 'im_reply', args: '{"text":"结论"}', status: 'done' },
      { kind: 'text', text: '结论' },
    ],
  }, { final: true, now: 1_125_000 })
  assert.doesNotMatch(markdown, /\*\*回复\*\*/u)
  assert.match(markdown, /✅ 回复飞书 · `结论`/u)
})

test('步骤超出上限只保留最近几条', () => {
  const segments = Array.from({ length: 10 }, (_, index) => ({
    kind: 'tool', callId: String(index), name: 'read', args: JSON.stringify({ path: `src/${index}.ts` }), status: 'done',
  }))
  const markdown = buildMarkdown({ ...base, segments, status: 'done' }, { final: true, maxSteps: 3, now: 1_125_000 })
  assert.match(markdown, /\*\*最近步骤\*\*（前 7 次工具调用已省略）：/u)
  assert.doesNotMatch(markdown, /src\/0\.ts/u)
  assert.match(markdown, /src\/9\.ts/u)
})

test('工具摘要与耗时格式', () => {
  assert.equal(toolSummary('apply_patch', '{"patch":"*** Begin Patch\\n*** Update File: src/a.ts\\n*** End Patch"}'), 'src/a.ts')
  assert.equal(toolSummary('mcp__jira__getJiraIssue', '{"issueIdOrKey":"ISP-1434"}'), 'ISP-1434')
  assert.equal(toolLabel('mcp__figma__get_design_context'), 'figma · 读取设计稿')
  assert.equal(formatDuration(59_000), '59 秒')
  assert.equal(formatDuration(60_000), '1 分')
  assert.equal(formatDuration(3_661_000), '1 小时 1 分')
})

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const contentText = content => content[0].attrs.content

function harness({ streamFails = false } = {}) {
  const updates = []
  const closes = []
  const sends = []
  const ctx = {
    logger: { warn() {} },
    im: {
      markdown: {
        parse: markdown => ({ elements: [{ type: 'text', attrs: { content: markdown }, children: [] }] }),
      },
    },
  }
  const io = {
    async stream() {
      if (streamFails) throw new Error('stream unavailable')
      return {
        update(content) { updates.push(content) },
        async close(content) { closes.push(content) },
      }
    },
    async send(content) { sends.push(content) },
  }
  return { ctx, io, updates, closes, sends }
}

test('渲染器按节流更新同一条流并在结束时收尾', async () => {
  const { ctx, io, updates, closes, sends } = harness()
  const renderer = createProgressRenderer({ ctx, throttleMs: 10, tickMs: 1000 })
  const turn = renderer.begin(base, io)
  await sleep(25)
  turn.update({
    ...base,
    segments: [
      { kind: 'tool', callId: '1', name: 'bash', args: '{"command":"npm test"}', status: 'running' },
    ],
  })
  await sleep(25)
  await turn.end({
    ...base,
    status: 'done',
    updatedAt: 1_030_000,
    segments: [
      { kind: 'tool', callId: '1', name: 'bash', args: '{"command":"npm test"}', status: 'done' },
    ],
  })
  assert.ok(updates.length >= 1)
  assert.equal(closes.length, 1)
  assert.equal(sends.length, 0)
  const finalMarkdown = contentText(closes[0])
  assert.match(finalMarkdown, /\*\*执行完成\*\*/u)
  assert.match(finalMarkdown, /工具调用 1 次/u)
})

test('流打不开时在结束时退回为一次普通发送', async () => {
  const { ctx, io, updates, closes, sends } = harness({ streamFails: true })
  const renderer = createProgressRenderer({ ctx, throttleMs: 10, tickMs: 1000 })
  const turn = renderer.begin(base, io)
  await sleep(10)
  await turn.end({ ...base, status: 'cancelled', updatedAt: 1_060_000 })
  assert.equal(updates.length, 0)
  assert.equal(closes.length, 0)
  assert.equal(sends.length, 1)
  assert.match(contentText(sends[0]), /\*\*已停止\*\*/u)
})
