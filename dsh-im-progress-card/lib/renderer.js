/**
 * IM 输出渲染器：每轮托管会话打开一条流式消息，按节流节奏把活动快照重绘成卡片。
 */

import { buildMarkdown } from './format.js'

export function createProgressRenderer({
  ctx,
  id = 'progress-card',
  maxSteps = 6,
  throttleMs = 2000,
  tickMs = 5000,
  now = Date.now,
}) {
  return {
    id,
    begin(activity, io) {
      return new TurnProgress({ ctx, io, activity, maxSteps, throttleMs, tickMs, now })
    },
  }
}

class TurnProgress {
  constructor({ ctx, io, activity, maxSteps, throttleMs, tickMs, now }) {
    this.ctx = ctx
    this.io = io
    this.latest = activity
    this.maxSteps = maxSteps
    this.throttleMs = throttleMs
    this.tickMs = Math.max(tickMs, throttleMs)
    this.now = now
    this.stream = null
    this.streamFailed = false
    this.closed = false
    this.lastSentAt = 0
    this.lastMarkdown = ''
    this.renderTimer = null
    this.tickTimer = null
    this.ready = this.open()
    this.tickTimer = setInterval(() => {
      if (!this.closed) this.schedule()
    }, this.tickMs)
    this.tickTimer.unref?.()
  }

  warn(message, error) {
    try {
      this.ctx?.logger?.warn?.(`dsh-im-progress-card: ${message}: ${error instanceof Error ? error.message : String(error)}`)
    } catch {
      // 日志失败不影响卡片
    }
  }

  async open() {
    try {
      this.stream = await this.io.stream({ intervalMs: Math.max(300, this.throttleMs), firstDelayMs: 0 })
      if (!this.closed) this.schedule()
    } catch (error) {
      this.streamFailed = true
      this.warn('无法打开流式消息', error)
    }
  }

  update(activity) {
    if (this.closed) return
    this.latest = activity
    this.schedule()
  }

  schedule() {
    if (this.closed || this.streamFailed || this.renderTimer !== null) return
    const wait = Math.max(0, this.throttleMs - (this.now() - this.lastSentAt))
    this.renderTimer = setTimeout(() => {
      this.renderTimer = null
      void this.flush()
    }, wait)
    this.renderTimer.unref?.()
  }

  content(markdown, final) {
    try {
      const parsed = this.ctx.im.markdown.parse(markdown, { final })
      return parsed.elements.length > 0 ? parsed.elements : null
    } catch (error) {
      this.warn('无法解析卡片内容', error)
      return null
    }
  }

  async flush() {
    if (this.closed) return
    await this.ready
    if (this.closed || this.stream === null) return
    const markdown = buildMarkdown(this.latest, { final: false, maxSteps: this.maxSteps, now: this.now() })
    if (markdown === this.lastMarkdown) return
    const content = this.content(markdown, false)
    if (content === null) return
    this.lastMarkdown = markdown
    this.lastSentAt = this.now()
    try {
      this.stream.update(content)
    } catch (error) {
      this.warn('更新卡片失败', error)
    }
  }

  async end(activity) {
    if (this.closed) return
    this.closed = true
    this.latest = activity
    if (this.renderTimer !== null) clearTimeout(this.renderTimer)
    clearInterval(this.tickTimer)
    await this.ready
    const markdown = buildMarkdown(activity, { final: true, maxSteps: this.maxSteps, now: this.now() })
    const content = this.content(markdown, true)
    if (content === null) return
    if (this.stream !== null) {
      try {
        await this.stream.close(content)
      } catch (error) {
        this.warn('结束卡片失败', error)
      }
      return
    }
    if (!this.streamFailed) return
    try {
      await this.io.send(content)
    } catch (error) {
      this.warn('补发结果卡片失败', error)
    }
  }
}
