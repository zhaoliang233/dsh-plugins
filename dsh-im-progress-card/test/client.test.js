import assert from 'node:assert/strict'
import test from 'node:test'

let definition
globalThis.window = { __ModuleLoader__: { load(value) { definition = value } } }
await import('../client.js')

function createClient(options = {}) {
  const calls = { edits: [], resets: [], saves: 0, discards: 0, disposed: 0, configEntries: [] }
  const fields = options.fields ?? {
    rendererId: { text: 'progress-card', overridden: false, invalid: false },
    maxSteps: { text: '6', overridden: false, invalid: false },
    throttleMs: { text: '2000', overridden: false, invalid: false },
    tickMs: { text: '5000', overridden: false, invalid: false }
  }
  const shell = options.shell ?? {
    available: true, writable: true, dirty: false, invalid: false, saving: false, failed: false
  }
  class StubSettingsFormModel {
    constructor(scope, specs) {
      this.scope = scope
      this.specs = specs
      StubSettingsFormModel.last = this
    }
    bind(project) {
      this.project = project
      return { getSnapshot: () => project(), subscribe: () => () => {} }
    }
    shell() { return shell }
    field(name) { return fields[name] ?? { text: '', overridden: false, invalid: false } }
    actions() {
      return {
        edit: (field, text) => { calls.edits.push([field, text]) },
        resetField: (field) => { calls.resets.push(field) },
        save: () => { calls.saves += 1 },
        discard: () => { calls.discards += 1 }
      }
    }
    dispose() { calls.disposed += 1 }
  }
  let cursor = 0
  const states = []
  const React = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) { return { type, props: props || {}, children } },
    useState(initial) {
      const index = cursor++
      if (!(index in states)) states[index] = initial
      return [states[index], (value) => {
        states[index] = typeof value === 'function' ? value(states[index]) : value
      }]
    },
    useSyncExternalStore(subscribe, get) { return get() }
  }
  const Button = (props) => ({ type: 'button', props: props || {} })
  const Modal = (props) => ({ type: 'Modal', props: props || {} })
  const SettingsForm = (props) => ({ type: 'SettingsForm', props: props || {} })
  const SettingsValueField = (props) => ({ type: 'SettingsValueField', props: props || {} })
  const IconPlay = (props) => ({ type: 'IconPlay', props: props || {} })
  const primitives = {
    Button,
    Modal,
    SettingsForm,
    SettingsFormModel: StubSettingsFormModel,
    SettingsValueField,
    IconPlayOutlineMedium: IconPlay
  }
  const plugin = definition.factory((id) => {
    if (id === 'react') return React
    if (id === '@deepseek-ai/dsh-client-ui-primitives') return primitives
    throw new Error(`unexpected require: ${id}`)
  })
  return {
    plugin,
    calls,
    React,
    Button,
    Modal,
    SettingsForm,
    SettingsValueField,
    IconPlay,
    render(component, props) {
      cursor = 0
      return component(props)
    }
  }
}

function collect(node, found = []) {
  if (Array.isArray(node)) {
    for (const child of node) collect(child, found)
    return found
  }
  if (node === null || typeof node !== 'object') return found
  found.push(node)
  for (const child of node.children ?? []) collect(child, found)
  if (node.props && node.props.footer !== undefined) collect(node.props.footer, found)
  return found
}

function createStyleDocument() {
  const styles = []
  const head = { appendChild(node) { styles.push(node) } }
  return {
    styles,
    document: {
      head,
      getElementById(id) { return styles.find((style) => style.id === id) ?? null },
      createElement() { return { id: '', dataset: {}, textContent: '', remove() {} } }
    }
  }
}

function applyWith(plugin, extras = {}) {
  const registrations = []
  const cleanups = []
  const styles = createStyleDocument()
  const previousDocument = globalThis.document
  globalThis.document = styles.document
  try {
    const controller = {
      getSnapshot: () => ({ status: 'ready', value: {}, writable: true, revision: 1 }),
      subscribe: () => () => {},
      mutate: async () => true
    }
    const ctx = {
      configForms: {
        get(entry) { extras.calls?.configEntries.push(entry); return extras.controller === null ? undefined : (extras.controller ?? controller) }
      },
      effect(factory) { const cleanup = factory(); cleanups.push(typeof cleanup === 'function' ? cleanup : () => {}) },
      slots: {
        inject(_name, factory) { factory(); return () => {} },
        register(options, component) { registrations.push({ options, component }); return () => {} }
      }
    }
    plugin.apply(ctx)
    return { registrations, cleanups, styles }
  } finally {
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  }
}

test('client registers the settings page, row form, and activation guide with injected styles', () => {
  const { plugin, calls, IconPlay } = createClient()
  const { registrations, cleanups, styles } = applyWith(plugin, { calls })
  assert.deepEqual(plugin.inject, ['slots', 'configForms'])
  assert.deepEqual(calls.configEntries, ['dsh-im-progress-card'])
  const byName = (name) => registrations.find((item) => item.options.name === name)

  assert.equal(byName('settings.section').options.id, 'im-progress-card')
  assert.equal(byName('settings.section').options.order, 150)
  assert.equal(byName('settings.section').options.label, 'IM 执行进度卡片')
  assert.equal(typeof byName('settings.section').options.inject, 'function')
  assert.equal(byName('settings.section.icon').options.id, 'im-progress-card')
  assert.equal(byName('settings.section.icon').options.order, 150)
  assert.equal(byName('plugins.row.config').options.key, 'dsh-im-progress-card#dsh-im-progress-card')
  assert.equal(byName('plugins.bundle.activation').options.key, 'dsh-im-progress-card')

  assert.equal(styles.styles.length, 1)
  assert.equal(styles.styles[0].dataset.plugin, 'dsh-im-progress-card')
  assert.equal(styles.styles[0].textContent.includes('.dsh-im-pc-section{'), true)
  assert.equal(styles.styles[0].textContent.includes('display:flex'), true)
  assert.match(styles.styles[0].textContent, /\.dsh-im-pc-section-title\{/)

  const iconTree = byName('settings.section.icon').component({ size: 16 })
  assert.equal(iconTree.type, IconPlay, '图标组件必须直接返回图标元素，不包 span')

  const sectionTree = byName('settings.section').component({ close() {} })
  assert.equal(sectionTree.props.className, 'dsh-im-pc-section')
  assert.equal(collect(sectionTree).some((node) => node.children?.includes?.('IM 执行进度卡片')), true)
  for (const cleanup of cleanups.reverse()) cleanup()
  assert.equal(calls.disposed, 1, '插件卸载时释放配置表单订阅')
})

test('shared form renders official SettingsForm fields and forwards edit/save/discard', () => {
  const { plugin, calls, render, SettingsForm, SettingsValueField } = createClient()
  const internals = plugin.__internals
  assert.equal(internals.ProgressCardSettings({ view: 'summary' }), 'IM 执行进度卡片：渲染器 id、工具调用条数与刷新间隔')

  const { registrations } = applyWith(plugin, { calls })
  const face = registrations.find((item) => item.options.name === 'plugins.row.config').options.inject()
  const tree = render(internals.ProgressCardSettings, { ...face, view: 'page' })
  assert.equal(tree.type, SettingsForm)
  assert.equal(tree.props.labels.save, '保存')
  assert.equal(tree.props.labels.saveFailed, '保存失败，请检查输入后重试。')
  assert.equal(tree.props.state.available, true)
  assert.equal(tree.props.state.writable, true)
  const fields = collect(tree).filter((node) => node.type === SettingsValueField)
  assert.equal(fields.length, 4)
  assert.deepEqual(fields.map((node) => node.props.label), [
    '渲染器 id', '最近工具调用条数', '卡片更新间隔（毫秒）', '耗时刷新间隔（毫秒）'
  ])
  assert.equal(fields[0].props.text, 'progress-card')
  assert.equal(fields[1].props.numeric, true)
  assert.equal(fields[2].props.invalidLabel, '请输入不小于 300 的数字')
  fields[1].props.onEdit('8')
  assert.deepEqual(calls.edits, [['maxSteps', '8']])
  fields[0].props.onReset()
  assert.deepEqual(calls.resets, ['rendererId'])
  tree.props.onSave()
  tree.props.onDiscard()
  assert.equal(calls.saves, 1)
  assert.equal(calls.discards, 1)
})

test('the Settings page wraps the same shared form with its own title', () => {
  const { plugin, render } = createClient()
  const internals = plugin.__internals
  const face = {
    getFormState: () => internals.UNAVAILABLE_FORM_STATE,
    subscribeForm: () => () => {},
    edit: () => {},
    resetField: () => {},
    save: () => {},
    discard: () => {}
  }
  const section = render(internals.ProgressCardSection, face)
  assert.equal(section.type, 'section')
  assert.equal(section.props.className, 'dsh-im-pc-section')
  const title = collect(section).find((node) => node.type === 'h2')
  assert.equal(title.children[0], 'IM 执行进度卡片')
  const inner = collect(section).find((node) => node.type === internals.ProgressCardSettings)
  assert.notEqual(inner, undefined, '设置页必须渲染共享表单组件')
  const form = render(internals.ProgressCardSettings, inner.props)
  assert.equal(form.props.state.available, false, '不可用时显示官方 SettingsForm 的 unavailable 状态')
})

test('form field specs enforce the same bounds as the Host config', () => {
  const { plugin } = createClient()
  const specs = Object.fromEntries(plugin.__internals.FORM_SPECS.map((spec) => [spec.field, spec]))
  assert.deepEqual(specs.rendererId.parse(' custom '), { kind: 'set', value: 'custom' })
  assert.deepEqual(specs.rendererId.parse('  '), { kind: 'clear' })
  assert.equal(specs.maxSteps.parse('0'), undefined)
  assert.equal(specs.maxSteps.parse('2.5'), undefined)
  assert.deepEqual(specs.maxSteps.parse('3'), { kind: 'set', value: 3 })
  assert.equal(specs.throttleMs.parse('299'), undefined)
  assert.deepEqual(specs.throttleMs.parse('300'), { kind: 'set', value: 300 })
  assert.equal(specs.tickMs.parse('999'), undefined)
  assert.deepEqual(specs.tickMs.parse('1000'), { kind: 'set', value: 1000 })
  assert.deepEqual(specs.tickMs.parse(''), { kind: 'clear' })
})

test('without configForms the form stays unavailable instead of throwing', () => {
  const { plugin, render } = createClient()
  const { registrations } = applyWith(plugin, { controller: null })
  const face = registrations.find((item) => item.options.name === 'settings.section').options.inject()
  const tree = render(plugin.__internals.ProgressCardSection, face)
  const inner = collect(tree).find((node) => node.type === plugin.__internals.ProgressCardSettings)
  const form = render(plugin.__internals.ProgressCardSettings, inner.props)
  assert.equal(form.props.state.available, false)
  assert.doesNotThrow(() => face.edit('maxSteps', '8'))
  assert.doesNotThrow(() => face.save())
})

test('activation guide offers a later action and a details action', () => {
  const { plugin, Modal, Button } = createClient()
  const events = []
  const tree = plugin.__internals.ActivationGuide({
    onDismiss: () => events.push('dismiss'),
    onOpenDetails: () => events.push('open')
  })
  assert.equal(tree.type, Modal)
  const buttons = collect(tree).filter((node) => node.type === Button)
  assert.equal(buttons.length, 2)
  for (const button of buttons) button.props.onClick()
  assert.deepEqual(events, ['dismiss', 'open'])
})
