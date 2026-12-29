// Generate local-only DSH 0.4 page probes. No install, network, profile writes or build dependencies.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const out = process.argv[2]
if (!out || process.argv.length !== 3) throw new Error('Usage: node page-fixtures.mjs NEW_DIRECTORY')
mkdirSync(resolve(out))

function panelFactory(kind, pkg, id, require, register) {
  const { createElement: h, useState, useEffect, useRef } = require('react')
  const button = (label, onClick) => h('button', { type: 'button', onClick,
    style: { padding: '6px 10px', border: '1px solid #8397a980', borderRadius: 7, cursor: 'pointer', color: 'inherit', background: '#859ab114' } }, label)
  const icon = ({ size = 16 }) => h('svg', { width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true },
    h('path', { d: 'M2 2h12v12H2zM6 2v12', fill: 'none', stroke: 'currentColor' }))
  function Probe({ place, compact, children }) {
    const [value, setValue] = useState('')
    const [count, setCount] = useState(0)
    return h('section', { 'data-dsh-probe': place, 'aria-label': place,
      style: { boxSizing: 'border-box', padding: compact ? 8 : 16, maxWidth: 740, width: '100%',
        overflowWrap: 'anywhere', color: 'inherit', fontSize: 14 } },
      h('strong', { style: { fontFamily: 'monospace', fontSize: compact ? 13 : 16 } }, place),
      !compact && h('p', { style: { marginBlock: 10, opacity: 0.8 } }, '筛选树种或增加计数，切换页面后观察临时状态。'),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, marginBlock: 10 } },
        h('input', { value, placeholder: '筛选样例', 'aria-label': '筛选样例',
          style: { minWidth: 0, maxWidth: '100%', border: '1px solid #8397a980', borderRadius: 7, padding: '6px 10px', color: 'inherit', background: 'transparent' },
          onChange: e => setValue(e.target.value) }),
        button('计数 ' + count, () => setCount(n => n + 1)), children),
      !compact && h('ul', { style: { padding: 0, listStyle: 'none' } },
        ['白桦', '云杉', '银杏'].filter(x => x.includes(value)).map(x =>
          h('li', { key: x, style: { padding: 10, borderLeft: '3px solid #318573', background: '#31857314', marginBottom: 4 } }, x))))
  }
  const panel = (place, children, compact) => h(Probe, { place, key: place, compact }, children)
  return {
    inject: kind === 'main' ? ['slots', 'layout'] : ['slots'],
    apply(ctx) {
      function slot(name, options, Component, owner = ctx) {
        owner.effect(() => owner.slots.inject(name, () =>
          owner.slots.register({ name, ...options }, Component)))
      }
      register({ ctx, id, pkg, slot, icon, h, button, panel, useRef, useEffect })
    },
  }
}

const examples = {
  main: function main({ ctx, id, slot, icon, button, panel }) {
    slot('main', { key: id }, () => panel('main', button('返回会话', () => ctx.layout.selectPanel(null))))
    slot('sidebar.panellist', { id, order: 60, label: () => '页面实验室' }, icon)
  },
  tab: function tab({ id, pkg, slot, h, button, panel }) {
    slot('plugins.tab', { id, order: 65, label: () => '标签实验' }, p => p.page === 'sample'
      ? panel('plugins.tab/sample', button('回到列表', p.closePage))
      : panel('plugins.tab', [h('span', { key: 1 }, button('打开样例详情', () => p.openPage('sample'))),
        h('span', { key: 2 }, button('查看本包', () => p.openPackage(pkg)))]))
    slot('plugins.bundle.config', { key: pkg }, p => p.view === 'page' ? panel('plugins.bundle.config') : null)
    slot('plugins.row.config', { key: pkg + '#' + id }, p => p.view === 'page'
      ? panel('plugins.row.config') : h('span', null, '组件摘要'))
    slot('plugins.bundle.settings', { id }, ({ subject }) =>
      subject.kind === 'bundle' && subject.pkg.name === pkg ? panel('plugins.bundle.settings', null, true) : null)
    slot('plugins.detail.section', { id }, ({ subject }) =>
      subject.kind === 'item' && subject.id === id ? panel('plugins.detail.section', null, true) : null)
    slot('plugins.item', { id, label: () => '内置项实验', order: 8 }, p => p.view === 'page'
      ? panel('plugins.item') : h('span', null, '设置摘要'))
  },
  section: function section({ ctx, id, slot, button, panel }) {
    ctx.inject(['pluginSections'], scope => {
      const snapshot = { label: '分组实验', entries: [{ id: 'one', label: '样例甲' }, { id: 'two', label: '样例乙' }] }
      scope.effect(() => scope.pluginSections.register({ id, order: 40,
        source: { getSnapshot: () => snapshot, subscribe: () => () => {} } }))
      slot('plugins.section.detail', { key: id }, p => panel('plugins.section.detail/' + p.entryId,
        button('切换条目', () => p.selectEntry(p.entryId === 'one' ? 'two' : 'one'))), scope)
    })
  },
  settings: function settings({ id, slot, icon, button, panel }) {
    slot('settings.section', { id, order: 240013, label: () => '设置实验' }, ({ close }) =>
      panel('settings.section', button('关闭本页', close)))
    slot('settings.section.icon', { id }, icon)
    slot('settings.general.group.display.item', { id, order: 92 }, () => panel('settings.general.group.display.item', null, true))
    slot('settings.general.group', { id, order: 65, label: () => '专用分组实验' },
      () => panel('settings.general.group'))
    slot('settings.general.item', { id, order: 92 }, () => panel('settings.general.item', null, true))
  },
  side: function side({ ctx, id, pkg, slot, h, button, panel }) {
    ctx.inject(['sidebarRightTabs', 'sidebarRight'], scope => {
      const right = scope.sidebarRight
      scope.effect(() => scope.sidebarRightTabs.register({ id: pkg, kind: id, title: () => '会话实验' }))
      slot('sidebar.right.pane.tab', { key: pkg }, () => panel('sidebar.right.pane.tab'), scope)
      slot('sidebar.right.pane.tab.title', { key: pkg }, () => h('span', null, '会话实验'), scope)
      slot('sidebar.footer.action', { id, order: 50 }, () => button('打开会话实验', () => {
        const target = right.commandTarget()
        if (target) right.openTabFromTarget(id, target)
      }), scope)
    })
  },
  overlay: function overlay({ id, slot, h, button, panel, useRef, useEffect }) {
    const events = new EventTarget()
    slot('sidebar.footer.action', { id, order: 55 }, () => button('弹层实验', () => events.dispatchEvent(new Event('show'))))
    function Overlay() {
      const ref = useRef(null)
      useEffect(() => {
        const show = () => ref.current?.showModal()
        events.addEventListener('show', show)
        return () => events.removeEventListener('show', show)
      }, [])
      return h('dialog', { ref, 'aria-label': '弹层实验', style: { margin: 'auto', padding: 12, borderRadius: 12 } },
        panel('shell.overlay', button('关闭弹层', () => ref.current.close())))
    }
    slot('shell.overlay', { id }, Overlay)
  },
}

const peers = {
  main: ['layout', 'sidebar'],
  tab: ['plugin-manager'],
  section: ['plugin-manager'],
  settings: ['settings', 'settings-general'],
  side: ['sidebar', 'sidebar-right'],
  overlay: ['layout', 'sidebar'],
}
for (const [kind, modules] of Object.entries(peers)) {
  const id = 'page-probe-' + kind
  const name = '@local/' + id
  const dir = join(out, id)
  mkdirSync(dir)
  const manifest = {
    name, version: '0.0.1', private: true, type: 'module', main: './index.js',
    engines: { dsh: '>=0.4.0-rc.1 <0.5.0-0' },
    exports: { '.': './index.js', './client': './client.js', './package.json': './package.json', './cordis.patch.yml': './cordis.patch.yml' },
    dsh: { bundle: { patch: './cordis.patch.yml' },
      client: { platform: 'web', inject: modules.map(x => '@deepseek-ai/dsh-client-ui-' + x) } },
  }
  writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest, null, 2) + '\n')
  writeFileSync(join(dir, 'cordis.patch.yml'), "- insert:\n    - id: " + id + "\n      name: '" + name + "'\n")
  writeFileSync(join(dir, 'index.js'), 'export function apply() {}\n')
  writeFileSync(join(dir, 'client.js'), 'window.__ModuleLoader__.load({\n  id: ' + JSON.stringify(name) +
    ',\n  factory: require => (' + panelFactory.toString() + ')(' + [kind, name, id].map(x => JSON.stringify(x)).join(', ') +
    ', require, ' + examples[kind].toString() + '),\n  meta: () => ({}),\n})\n')
}
