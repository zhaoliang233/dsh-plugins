window.__ModuleLoader__.load({
  id: 'dsh-im-thread-sessions',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const primitives = require('@deepseek-ai/dsh-client-ui-primitives')
    const { Button, Modal } = primitives

    const PLUGIN_ID = 'dsh-im-thread-sessions'

    /** 启用插件后的引导：说明话题会话的分流方式。 */
    function ActivationGuide(props) {
      const onDismiss = typeof props?.onDismiss === 'function' ? props.onDismiss : () => {}
      const onOpenDetails = typeof props?.onOpenDetails === 'function' ? props.onOpenDetails : onDismiss
      return React.createElement(Modal, {
        open: true,
        title: 'IM 话题独立会话已启用',
        closeLabel: '关闭',
        onClose: onDismiss,
        footer: React.createElement(React.Fragment, null,
          React.createElement(Button, { variant: 'outline', onClick: onDismiss }, '稍后'),
          React.createElement(Button, { variant: 'primary', onClick: onOpenDetails }, '查看插件'))
      }, React.createElement('p', { style: { margin: 0, fontSize: '13px', lineHeight: '20px' } },
        '在飞书等 IM 话题里 @机器人 发消息，每个话题会创建独立的 DSH 托管会话；私聊与普通群消息仍走原来的分派会话。'))
    }

    function apply(ctx) {
      ctx.slots.inject('plugins.bundle.activation', () => ctx.slots.register({
        name: 'plugins.bundle.activation',
        key: PLUGIN_ID
      }, ActivationGuide))
    }

    exports.inject = ['slots']
    exports.apply = apply
    exports.__internals = Object.freeze({ ActivationGuide })
    return module.exports
  }
})
