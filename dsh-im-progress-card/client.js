window.__ModuleLoader__.load({
  id: 'dsh-im-progress-card',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const primitives = require('@deepseek-ai/dsh-client-ui-primitives')
    const {
      Button,
      Modal,
      SettingsForm,
      SettingsFormModel,
      SettingsValueField
    } = primitives

    const PLUGIN_ID = 'dsh-im-progress-card'
    const CONFIG_ENTRY = 'dsh-im-progress-card'
    const SECTION_ID = 'im-progress-card'
    const SECTION_LABEL = 'IM 执行进度卡片'
    const SECTION_ORDER = 150
    const STYLE_ID = `${PLUGIN_ID}-style`
    const ROW_KEY = `${PLUGIN_ID}#${PLUGIN_ID}`

    function iconOf(...names) {
      for (const name of names) {
        const candidate = primitives?.[name]
        if (typeof candidate === 'function' || (candidate !== null && typeof candidate === 'object')) return candidate
      }
      return () => null
    }
    const IconPlayOutline16 = iconOf('IconPlayOutlineMedium', 'IconPlayOutlineRegular', 'IconPlayOutline16')

    const styleText = `
.dsh-im-pc-section{width:100%;max-width:760px;color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:12px}
.dsh-im-pc-section-title{margin:0;font-size:16px;font-weight:500;line-height:24px}
.dsh-im-pc-section-desc{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}
.dsh-im-pc-dialog-text{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
`

    function installStyles(ctx) {
      if (typeof document === 'undefined' || document === null) return
      let style = document.getElementById(STYLE_ID)
      if (style === null) {
        style = document.createElement('style')
        style.id = STYLE_ID
        style.textContent = styleText
        style.dataset.references = '0'
        document.head.appendChild(style)
      } else if (style.textContent !== styleText) {
        style.textContent = styleText
      }
      style.dataset.plugin = PLUGIN_ID
      style.dataset.references = String(Number(style.dataset.references || '0') + 1)
      ctx.effect(() => () => {
        if (typeof document === 'undefined' || document === null) return
        const current = document.getElementById(STYLE_ID)
        if (current === null) return
        const remaining = Math.max(0, Number(current.dataset.references || '1') - 1)
        current.dataset.references = String(remaining)
        if (remaining === 0) current.remove()
      }, `${PLUGIN_ID}: styles`)
    }

    const FORM_LABELS = {
      unavailable: '当前设置不可用（Host 未提供配置表单）。',
      readOnly: '当前设置为只读，无法修改。',
      saveFailed: '保存失败，请检查输入后重试。',
      save: '保存',
      saving: '正在保存…'
    }

    const EMPTY_FIELD = { text: '', overridden: false, invalid: false }
    const UNAVAILABLE_FORM_STATE = {
      available: false,
      writable: false,
      dirty: false,
      invalid: false,
      saving: false,
      failed: false,
      rendererId: EMPTY_FIELD,
      maxSteps: EMPTY_FIELD,
      throttleMs: EMPTY_FIELD,
      tickMs: EMPTY_FIELD
    }

    function textFieldSpec(field) {
      return {
        field,
        format: value => typeof value === 'string' ? value : '',
        parse: (text) => {
          const trimmed = String(text).trim()
          return trimmed === '' ? { kind: 'clear' } : { kind: 'set', value: trimmed }
        }
      }
    }

    function boundedNumberFieldSpec(field, min, integer) {
      return {
        field,
        format: value => typeof value === 'number' ? String(value) : '',
        parse: (text) => {
          const trimmed = String(text).trim()
          if (trimmed === '') return { kind: 'clear' }
          const value = Number(trimmed)
          if (!Number.isFinite(value) || value < min || (integer === true && !Number.isInteger(value))) return undefined
          return { kind: 'set', value }
        }
      }
    }

    const FORM_SPECS = [
      textFieldSpec('rendererId'),
      boundedNumberFieldSpec('maxSteps', 1, true),
      boundedNumberFieldSpec('throttleMs', 300, false),
      boundedNumberFieldSpec('tickMs', 1000, false)
    ]

    const FORM_FIELDS = [
      { name: 'rendererId', label: '渲染器 id', hint: '需与机器人的 access.dispatch.output 一致；清空后恢复默认 progress-card。' },
      { name: 'maxSteps', label: '最近工具调用条数', hint: '卡片里保留的最近工具调用条数，最小 1。', numeric: true, invalidLabel: '请输入不小于 1 的整数' },
      { name: 'throttleMs', label: '卡片更新间隔（毫秒）', hint: '两次卡片更新的最小间隔，最小 300。', numeric: true, invalidLabel: '请输入不小于 300 的数字' },
      { name: 'tickMs', label: '耗时刷新间隔（毫秒）', hint: '没有新事件时刷新耗时的间隔，最小 1000。', numeric: true, invalidLabel: '请输入不小于 1000 的数字' }
    ]

    /**
     * Create the Host-backed form model shared by the plugin-page row form and the
     * Settings page. Both surfaces read the same configForms entry, so edits stay
     * in sync; without a config controller the form degrades to unavailable.
     */
    function createFormBinding(ctx) {
      const controller = typeof ctx?.configForms?.get === 'function' ? ctx.configForms.get(CONFIG_ENTRY) : undefined
      if (controller === null || controller === undefined
        || typeof SettingsFormModel !== 'function'
        || typeof controller.getSnapshot !== 'function'
        || typeof controller.subscribe !== 'function'
        || typeof controller.mutate !== 'function') {
        return {
          getFormState: () => UNAVAILABLE_FORM_STATE,
          subscribeForm: () => () => {},
          edit: () => {},
          resetField: () => {},
          save: () => {},
          discard: () => {},
          dispose: () => {}
        }
      }
      const model = new SettingsFormModel(controller, FORM_SPECS)
      const store = model.bind(() => ({
        ...model.shell(),
        rendererId: model.field('rendererId'),
        maxSteps: model.field('maxSteps'),
        throttleMs: model.field('throttleMs'),
        tickMs: model.field('tickMs')
      }))
      const actions = model.actions()
      return {
        getFormState: () => store.getSnapshot(),
        subscribeForm: (listener) => store.subscribe(listener),
        edit: actions.edit,
        resetField: actions.resetField,
        save: actions.save,
        discard: actions.discard,
        dispose: () => model.dispose()
      }
    }

    function renderField(props, state, spec) {
      const fieldState = state[spec.name] ?? EMPTY_FIELD
      const disabled = state.writable !== true || state.saving === true
      return React.createElement(SettingsValueField, {
        id: `dsh-im-pc-${spec.name}`,
        label: spec.label,
        hint: spec.hint,
        text: fieldState.text,
        overridden: fieldState.overridden === true,
        invalid: fieldState.invalid === true,
        overriddenLabel: '已自定义',
        resetLabel: '恢复默认',
        invalidLabel: spec.invalidLabel ?? '请输入有效的值',
        disabled,
        ...(spec.numeric === true ? { numeric: true } : {}),
        onEdit: (text) => { props.edit(spec.name, text) },
        onReset: () => { props.resetField(spec.name) }
      })
    }

    /**
     * Shared form used by the plugin page row config (`view: 'summary' | 'page'`)
     * and the Settings page. Official SettingsForm owns the save/discard footer
     * and read-only/unavailable notices; SettingsValueField owns field chrome.
     */
    function ProgressCardSettings(props) {
      const subscribe = typeof props?.subscribeForm === 'function' ? props.subscribeForm : () => () => {}
      const getSnapshot = typeof props?.getFormState === 'function' ? props.getFormState : () => UNAVAILABLE_FORM_STATE
      const state = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
      if (props?.view === 'summary') return 'IM 执行进度卡片：渲染器 id、工具调用条数与刷新间隔'
      if (typeof SettingsForm !== 'function' || typeof SettingsValueField !== 'function') return null
      if (state === null || typeof state !== 'object') return null
      return React.createElement(
        SettingsForm,
        { labels: FORM_LABELS, state, onSave: () => { props.save() }, onDiscard: () => { props.discard() } },
        ...FORM_FIELDS.map(spec => renderField(props, state, spec))
      )
    }

    /** 设置菜单里的独立设置页。 */
    function ProgressCardSection(props) {
      return React.createElement('section', { className: 'dsh-im-pc-section', 'aria-label': SECTION_LABEL },
        React.createElement('h2', { className: 'dsh-im-pc-section-title' }, SECTION_LABEL),
        React.createElement('p', { className: 'dsh-im-pc-section-desc' },
          '控制 IM 聊天里的执行进度卡片：渲染器 id、最近工具调用条数与刷新间隔；保存后热生效。'),
        React.createElement(ProgressCardSettings, { ...props, view: 'page' }))
    }

    /** 必须直接返回图标元素：壳层 .navIcon 是 flex 容器，外包 span 的继承行高会让图标与文字错位。 */
    function ProgressCardSectionIcon(props) {
      const size = typeof props?.size === 'number' ? props.size : 16
      if (typeof IconPlayOutline16 !== 'function') return null
      return React.createElement(IconPlayOutline16, { size })
    }

    /** 启用插件后的引导：提醒把机器人的输出渲染器设为 progress-card。 */
    function ActivationGuide(props) {
      const onDismiss = typeof props?.onDismiss === 'function' ? props.onDismiss : () => {}
      const onOpenDetails = typeof props?.onOpenDetails === 'function' ? props.onOpenDetails : onDismiss
      return React.createElement(Modal, {
        open: true,
        title: 'IM 执行进度卡片已启用',
        closeLabel: '关闭',
        onClose: onDismiss,
        footer: React.createElement(React.Fragment, null,
          React.createElement(Button, { variant: 'outline', onClick: onDismiss }, '稍后'),
          React.createElement(Button, { variant: 'primary', onClick: onOpenDetails }, '查看插件'))
      }, React.createElement('p', { className: 'dsh-im-pc-dialog-text' },
        '把机器人的 access.dispatch.output 设为 progress-card，之后该机器人收到的消息就会在聊天里附带实时进度卡片。也可以在「设置 → IM 执行进度卡片」里调整卡片参数。'))
    }

    const inject = ['slots', 'configForms']

    function apply(ctx) {
      installStyles(ctx)
      const form = createFormBinding(ctx)
      ctx.effect(() => () => { form.dispose() }, `${PLUGIN_ID}: settings form`)
      const face = () => ({
        getFormState: form.getFormState,
        subscribeForm: form.subscribeForm,
        edit: form.edit,
        resetField: form.resetField,
        save: form.save,
        discard: form.discard
      })
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: SECTION_ID,
        order: SECTION_ORDER,
        label: SECTION_LABEL,
        inject: face
      }, ProgressCardSection))
      ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
        name: 'settings.section.icon',
        id: SECTION_ID,
        order: SECTION_ORDER
      }, ProgressCardSectionIcon))
      ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
        name: 'plugins.row.config',
        key: ROW_KEY,
        inject: face
      }, ProgressCardSettings))
      ctx.slots.inject('plugins.bundle.activation', () => ctx.slots.register({
        name: 'plugins.bundle.activation',
        key: PLUGIN_ID
      }, ActivationGuide))
    }

    exports.inject = inject
    exports.apply = apply
    exports.__internals = Object.freeze({
      ROW_KEY,
      SECTION_ID,
      SECTION_LABEL,
      SECTION_ORDER,
      FORM_SPECS,
      FORM_FIELDS,
      FORM_LABELS,
      UNAVAILABLE_FORM_STATE,
      ProgressCardSettings,
      ProgressCardSection,
      ProgressCardSectionIcon,
      ActivationGuide
    })
    return module.exports
  }
})
