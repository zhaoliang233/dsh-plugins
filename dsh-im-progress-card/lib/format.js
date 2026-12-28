/**
 * 把 IM 宿主的活动快照（ImActivity）格式化为卡片 GFM markdown。
 * 只处理纯数据与纯对象元素，不依赖 DSH 内部包。
 */

const TOOL_LABELS = {
  bash: '运行命令',
  pwsh: '运行命令',
  read: '读取文件',
  write: '写入文件',
  edit: '修改文件',
  apply_patch: '修改文件',
  glob: '查找文件',
  grep: '搜索内容',
  web_search: '搜索网页',
  web_fetch: '抓取网页',
  im_reply: '回复飞书',
  im_send: '发送飞书消息',
  im_send_file: '发送文件',
  im_read: '读取聊天',
  im_history: '读取聊天记录',
  im_read_image: '查看图片',
  im_read_file: '读取附件',
  subagent: '启动子代理',
  subagent_fork: '启动子代理',
  send_message: '联系子代理',
  list_agents: '查看子代理',
  wait_agent: '等待子代理',
  skill: '加载技能',
  read_image: '查看图片',
  job_list: '查看后台任务',
  job_output: '读取后台任务',
  job_kill: '停止后台任务',
  schedule_create: '创建定时任务',
  schedule_edit: '修改定时任务',
  schedule_list: '查看定时任务',
  schedule_view: '查看定时任务',
  session_search: '搜索历史会话',
  session_trace: '查看会话关系',
  session_event_search: '搜索会话事件',
  timeline_tree: '查看任务树',
  timeline_tasks: '更新任务清单',
  timeline_read: '查看任务',
  timeline_pull: '拉取任务',
  timeline_reply: '回复任务',
  create_goal: '设定目标',
  get_goal: '查看目标',
  update_goal: '更新目标',
  todo_write: '更新待办',
  terminal_open: '打开终端',
  terminal_send: '输入终端',
  terminal_read: '读取终端',
  terminal_close: '关闭终端',
  cordis_inspect: '检查运行时',
}

const MCP_TOOL_LABELS = {
  load_tools: '加载工具',
  getJiraIssue: '读取 Jira 工单',
  searchJiraIssuesUsingJql: '搜索 Jira',
  listJiraIssueComments: '读取 Jira 评论',
  getAccessibleAtlassianResources: '读取 Atlassian 站点',
  getConfluenceContent: '读取 Confluence',
  updateConfluenceContent: '更新 Confluence',
  get_design_context: '读取设计稿',
  get_screenshot: '查看设计截图',
  get_metadata: '读取设计元数据',
  get_variable_defs: '读取设计变量',
  get_figjam: '读取 FigJam',
  get_motion_context: '读取动效',
  get_code_connect_map: '读取 Code Connect',
}

const PUBLISH_TOOLS = new Set(['im_reply', 'im_send', 'im_send_file'])

function collapse(text) {
  return String(text ?? '').replace(/\s+/gu, ' ').trim()
}

function clip(text, max) {
  const chars = Array.from(text)
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : text
}

function parseArgs(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return {}
  try {
    const value = JSON.parse(raw)
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch {
    return {}
  }
}

function firstString(args, keys) {
  for (const key of keys) {
    const value = args[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return ''
}

export function toolLabel(name) {
  if (typeof name !== 'string') return '工具'
  if (name.startsWith('mcp__')) {
    const parts = name.split('__')
    const server = parts[1] ?? 'mcp'
    const tool = parts.slice(2).join('__')
    return `${server} · ${MCP_TOOL_LABELS[tool] ?? tool}`
  }
  return TOOL_LABELS[name] ?? name
}

/** 工具参数的一行摘要；只取最能让用户看懂当前动作的字段。 */
export function toolSummary(name, rawArgs) {
  const args = parseArgs(rawArgs)
  const raw = typeof rawArgs === 'string' ? rawArgs : ''
  if (name === 'apply_patch') {
    const patch = firstString(args, ['patch', 'input', 'raw']) || raw
    const match = /\*\*\* (?:Add|Update|Delete) File:\s*([^\n]+)/u.exec(patch)
    return match?.[1]?.trim() ?? ''
  }
  if (name === 'bash' || name === 'pwsh') return firstString(args, ['command']) || raw
  if (name === 'read' || name === 'write' || name === 'edit' || name === 'read_image') {
    return firstString(args, ['path', 'file_path', 'filePath'])
  }
  if (name === 'grep' || name === 'glob') {
    const pattern = firstString(args, ['pattern'])
    const path = firstString(args, ['path'])
    return [pattern && `「${pattern}」`, path && `@ ${path}`].filter(Boolean).join(' ')
  }
  if (name === 'web_search') {
    const queries = args.queries
    if (Array.isArray(queries) && typeof queries[0] === 'string') return queries[0]
    return firstString(args, ['query'])
  }
  if (name === 'web_fetch') return firstString(args, ['url'])
  if (name === 'im_reply' || name === 'im_send') return firstString(args, ['text', 'message'])
  if (name === 'im_send_file') return firstString(args, ['path', 'file_path'])
  if (name === 'subagent' || name === 'subagent_fork') return firstString(args, ['description', 'prompt'])
  if (name === 'skill') return firstString(args, ['name'])
  if (name === 'send_message') return firstString(args, ['agent'])
  if (name === 'schedule_create' || name === 'schedule_edit' || name === 'schedule_view') {
    return firstString(args, ['title', 'id'])
  }
  if (name?.startsWith('mcp__')) {
    const value = firstString(args, ['issueKey', 'issueIdOrKey', 'key', 'nodeId', 'fileKey', 'url', 'query', 'jql'])
    if (value !== '') return value
    const tools = args.tools
    if (Array.isArray(tools)) return tools.slice(0, 3).map(String).join(', ')
  }
  return firstString(args, [
    'description', 'title', 'pattern', 'path', 'file_path', 'command', 'query', 'url', 'prompt', 'text', 'message', 'name', 'id',
  ])
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000))
  if (total < 60) return `${total} 秒`
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  if (minutes < 60) return seconds === 0 ? `${minutes} 分` : `${minutes} 分 ${seconds} 秒`
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`
}

function triggerPreview(trigger) {
  const text = collapse(trigger?.text)
  if (text === '') return ''
  return clip(text.replace(/`/gu, "'"), 36)
}

function inlineSummary(text) {
  const cleaned = collapse(text).replace(/`/gu, "'")
  return cleaned === '' ? '' : clip(cleaned, 72)
}

function textPreview(text) {
  const cleaned = collapse(text).replace(/```/gu, '').replace(/`/gu, "'")
  return cleaned === '' ? '' : clip(cleaned, 200)
}

/**
 * 生成一轮活动的卡片 markdown。final=true 时用结束状态与耗时，不显示“当前动作”。
 */
export function buildMarkdown(activity, options = {}) {
  const final = options.final === true
  const maxSteps = Number.isInteger(options.maxSteps) && options.maxSteps > 0 ? options.maxSteps : 6
  const now = Number.isFinite(options.now) ? options.now : Date.now()
  const segments = Array.isArray(activity?.segments) ? activity.segments : []
  const tools = segments.filter(segment => segment?.kind === 'tool')
  const texts = segments.filter(segment => segment?.kind === 'text' && typeof segment.text === 'string' && segment.text.trim() !== '')
  const status = activity?.status ?? 'running'
  const startedAt = Number.isFinite(activity?.startedAt) ? activity.startedAt : now
  const endedAt = final && Number.isFinite(activity?.updatedAt) ? activity.updatedAt : now
  const elapsed = formatDuration(Math.max(0, endedAt - startedAt))

  const blocks = []
  let head = '**执行进度 · 运行中**'
  if (status === 'done') head = '**执行完成**'
  else if (status === 'error') head = '**执行出错**'
  else if (status === 'cancelled') head = activity?.disposed ? '**执行中断**' : '**已停止**'
  const meta = final
    ? `用时 ${elapsed} · 工具调用 ${tools.length} 次`
    : `已用 ${elapsed} · 工具调用 ${tools.length} 次`
  blocks.push(`${head} · ${meta}`)
  const task = triggerPreview(activity?.trigger)
  if (task !== '') blocks.push(`任务：${task}`)

  if (!final) {
    const current = [...tools].reverse().find(tool => tool.status === 'running') ?? tools.at(-1)
    if (current) {
      const summary = inlineSummary(toolSummary(current.name, current.args))
      blocks.push(`当前：${toolLabel(current.name)}${summary === '' ? '' : ` · \`${summary}\``}`)
    } else {
      blocks.push('当前：正在思考…')
    }
    const lastText = texts.at(-1)?.text
    if (lastText) {
      const preview = textPreview(lastText)
      if (preview !== '') blocks.push(`说明：${preview}`)
    }
  } else {
    if (typeof activity?.error === 'string' && activity.error.trim() !== '') {
      blocks.push(`**错误**：${clip(collapse(activity.error), 300)}`)
    }
    if (activity?.disposed === true) blocks.push('会话或宿主被中断，本轮未正常结束。')
    const published = tools.some(tool => PUBLISH_TOOLS.has(tool.name) && tool.status === 'done')
    if (status === 'done' && !published && texts.length > 0) {
      const reply = collapse(texts.at(-1).text)
      if (reply !== '') blocks.push(`**回复**：${clip(reply, 3000)}`)
    }
  }

  if (tools.length > 0) {
    const shown = tools.slice(-maxSteps)
    const hidden = tools.length - shown.length
    const stepLines = [hidden > 0 ? `**最近步骤**（前 ${hidden} 次工具调用已省略）：` : '**最近步骤**：']
    for (const tool of shown) {
      const icon = tool.status === 'running' ? '⏳' : tool.status === 'error' ? '❌' : '✅'
      const summary = inlineSummary(toolSummary(tool.name, tool.args))
      stepLines.push(`- ${icon} ${toolLabel(tool.name)}${summary === '' ? '' : ` · \`${summary}\``}`)
    }
    blocks.push(stepLines.join('\n'))
  } else if (final) {
    blocks.push('本轮没有工具调用。')
  }

  return blocks.join('\n\n')
}
