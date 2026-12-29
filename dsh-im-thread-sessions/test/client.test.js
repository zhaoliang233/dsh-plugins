import assert from 'node:assert/strict'
import test from 'node:test'

let definition
globalThis.window = { __ModuleLoader__: { load(value) { definition = value } } }
await import('../client.js')

test('client registers the activation guide for this bundle only', () => {
  const React = { Fragment: Symbol('Fragment'), createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }
  const Button = (props) => ({ type: 'button', props: props || {}, children: [] })
  const Modal = (props) => ({ type: 'Modal', props: props || {}, children: [] })
  const plugin = definition.factory((id) => {
    if (id === 'react') return React
    if (id === '@deepseek-ai/dsh-client-ui-primitives') return { Button, Modal }
    throw new Error(`unexpected require: ${id}`)
  })
  const registrations = []
  plugin.apply({
    slots: {
      inject(_name, factory) { factory(); return () => {} },
      register(options, component) { registrations.push({ options, component }); return () => {} }
    }
  })
  assert.deepEqual(plugin.inject, ['slots'])
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].options.name, 'plugins.bundle.activation')
  assert.equal(registrations[0].options.key, 'dsh-im-thread-sessions')
  const events = []
  const tree = registrations[0].component({
    onDismiss: () => events.push('dismiss'),
    onOpenDetails: () => events.push('open')
  })
  assert.equal(tree.type, Modal)
  const footer = tree.props.footer
  for (const button of footer.children) button.props.onClick()
  assert.deepEqual(events, ['dismiss', 'open'])
})
