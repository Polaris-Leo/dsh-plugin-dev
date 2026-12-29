import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

const script = fileURLToPath(new URL('../skills/dsh-plugin-dev/scripts/page-fixtures.mjs', import.meta.url))
const slots = {
  main: ['main', 'sidebar.panellist'],
  tab: ['plugins.tab', 'plugins.bundle.config', 'plugins.row.config', 'plugins.bundle.settings', 'plugins.detail.section', 'plugins.item'],
  section: ['plugins.section.detail'],
  settings: ['settings.section', 'settings.section.icon', 'settings.general.group.display.item', 'settings.general.group', 'settings.general.item'],
  side: ['sidebar.right.pane.tab', 'sidebar.right.pane.tab.title', 'sidebar.footer.action'],
  overlay: ['sidebar.footer.action', 'shell.overlay'],
}

test('generate six private page examples without overwriting an existing directory', t => {
  const root = mkdtempSync(join(tmpdir(), 'DSH UI '))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const out = join(root, 'examples')
  const generate = () => spawnSync(process.execPath, [script, out], { encoding: 'utf8' })
  const result = generate()
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(readdirSync(out).sort(), Object.keys(slots).map(k => 'page-probe-' + k).sort())
  for (const [kind, names] of Object.entries(slots)) {
    const id = 'page-probe-' + kind
    const read = file => readFileSync(join(out, id, file), 'utf8')
    const pkg = JSON.parse(read('package.json'))
    assert.equal(pkg.private, true)
    assert.equal(pkg.name, '@local/' + id)
    assert.ok(read(pkg.dsh.bundle.patch).includes('id: ' + id))
    for (const path of Object.values(pkg.exports)) assert.ok(read(path).trim())
    let client, section, tab
    const registered = new Map()
    const ctx = {
      inject: (_, apply) => apply(ctx), effect: apply => apply(),
      slots: {
        inject: (_, apply) => apply(),
        register: (options, render) => registered.set(options.name, { ...options, render }),
      },
      pluginSections: { register: def => { section = def } },
      sidebarRightTabs: { register: def => { tab = def } },
    }
    runInNewContext(read(pkg.exports['./client']), {
      window: { __ModuleLoader__: { load: module => { client = module } } }, EventTarget,
    })
    assert.equal(client.id, pkg.name)
    const primitives = '@deepseek-ai/dsh-client-ui-primitives'
    assert.ok(pkg.dsh.client.inject.includes(primitives))
    const source = read(pkg.exports['./client'])
    assert.doesNotMatch(source, /h\(['"](?:button|input|select|dialog|svg|textarea)['"]|#[0-9a-f]{3,8}\b|(?:rgb|hsl)a?\(/i)
    const ui = Object.fromEntries([
      'Button', 'Input', 'IconSearchOutlineRegular', 'IconLayersOutlineRegular', 'Modal',
      'Checkbox', 'SegmentedControl', 'Switch', 'Tag', 'Toast',
    ].map(key => [key, Symbol(key)]))
    const plugin = client.factory(name => {
      if (name === primitives) return ui
      assert.equal(name, 'react')
      return {
        createElement: (type, props, ...children) => ({ type, props, children }),
        useState: value => [value, () => {}], useId: () => 'probe', useEffect: () => {},
      }
    })
    assert.ok(plugin.inject.includes('slots'))
    plugin.apply(ctx)
    assert.deepEqual([...registered.keys()], names)
    const elements = function * (node) {
      if (!node || !node.type) return
      yield node
      for (const child of node.children.flat()) yield * elements(child)
    }
    if (kind === 'main') {
      const view = registered.get('main').render()
      const nodes = [...elements(view.type(view.props))]
      for (const key of ['Button', 'Input', 'Checkbox', 'Switch', 'SegmentedControl', 'Tag']) {
        assert.ok(nodes.some(n => n.type === ui[key]), key)
      }
      assert.equal(nodes.find(n => n.type === ui.Input).props.icon.type, ui.IconSearchOutlineRegular)
      assert.equal(registered.get('sidebar.panellist').render, ui.IconLayersOutlineRegular)
      assert.ok(plugin.inject.includes('layout'))
      assert.equal(registered.get('main').key, id)
      assert.equal(registered.get('sidebar.panellist').id, id)
    } else if (kind === 'tab') {
      assert.equal(registered.get('plugins.bundle.config').key, pkg.name)
      assert.equal(registered.get('plugins.row.config').key, pkg.name + '#' + id)
      const render = registered.get('plugins.tab').render
      let page
      const list = render({ openPage: key => { page = key } })
      list.children[0][0].children[0].props.onClick()
      assert.equal(page, 'sample')
      assert.equal(render({ page }).props.place, 'plugins.tab/sample')
    } else if (kind === 'section') {
      assert.equal(registered.get('plugins.section.detail').key, section.id)
      assert.equal(section.source.getSnapshot().entries.length, 2)
    } else if (kind === 'settings') {
      assert.equal(registered.get('settings.section').id, registered.get('settings.section.icon').id)
    } else if (kind === 'overlay') {
      const modal = registered.get('shell.overlay').render()
      assert.equal(modal.type, ui.Modal)
      assert.equal(modal.props.open, false)
      assert.equal(modal.props.footer.type, ui.Button)
      assert.ok(modal.props.closeLabel)
    } else if (kind === 'side') {
      const open = registered.get('sidebar.footer.action').render()
      assert.equal(open.children[0].type, ui.Button)
      assert.equal(registered.get('sidebar.right.pane.tab').key, tab.id)
      assert.equal(registered.get('sidebar.right.pane.tab.title').key, tab.id)
    }
  }
  const file = join(out, 'page-probe-main', 'client.js')
  writeFileSync(file, 'preserve')
  assert.notEqual(generate().status, 0)
  assert.equal(readFileSync(file, 'utf8'), 'preserve')
})
