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
    const plugin = client.factory(name => {
      assert.equal(name, 'react')
      return { createElement: (type, props, ...children) => ({ type, props, children }) }
    })
    assert.ok(plugin.inject.includes('slots'))
    plugin.apply(ctx)
    assert.deepEqual([...registered.keys()], names)
    if (kind === 'main') {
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
    } else if (kind === 'side') {
      assert.equal(registered.get('sidebar.right.pane.tab').key, tab.id)
      assert.equal(registered.get('sidebar.right.pane.tab.title').key, tab.id)
    }
  }
  const file = join(out, 'page-probe-main', 'client.js')
  writeFileSync(file, 'preserve')
  assert.notEqual(generate().status, 0)
  assert.equal(readFileSync(file, 'utf8'), 'preserve')
})
