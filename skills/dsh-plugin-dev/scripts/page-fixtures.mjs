// Generate local-only DSH 0.4 page probes. No install, network, profile writes or build dependencies.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const out = process.argv[2]
if (!out || process.argv.length !== 3) throw new Error('Usage: node page-fixtures.mjs NEW_DIRECTORY')
mkdirSync(resolve(out))

function panelFactory(kind, pkg, id, require, register) {
  const { createElement: h, useState, useEffect, useId } = require('react')
  const {
    Button, Checkbox, IconLayersOutlineRegular, IconSearchOutlineRegular, Input,
    Modal, SegmentedControl, Switch, Tag, Toast,
  } = require('@deepseek-ai/dsh-client-ui-primitives')
  const button = (label, onClick) => h(Button, { size: 'sm', variant: 'outline', onClick }, label)
  const icon = IconLayersOutlineRegular
  const row = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }
  const choices = [{ value: 'all', label: '全部' }, { value: 'evergreen', label: '常绿' }]
  function Probe({ place, compact, children }) {
    const [value, setValue] = useState('')
    const [count, setCount] = useState(0)
    const [enabled, setEnabled] = useState(true)
    const [reverse, setReverse] = useState(false)
    const [filter, setFilter] = useState('all')
    const controls = place === 'main'
    const base = useId()
    const trees = (filter === 'all' ? ['白桦', '云杉', '银杏'] : ['云杉']).filter(x => x.includes(value))
    if (reverse) trees.reverse()
    return h('section', { 'data-dsh-probe': place, 'aria-label': place,
      style: { boxSizing: 'border-box', padding: compact || place === 'shell.overlay' ? 0 : 16,
        maxWidth: 740, width: '100%', minWidth: 0, maxHeight: '100%', overflow: 'auto',
        display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, overflowWrap: 'anywhere' } },
      h('div', { style: row }, h('strong', null, place), !compact && h(Tag, { tone: 'neutral' }, '临时示例')),
      h('div', { style: row },
        h(Input, { value, placeholder: '筛选样例', 'aria-label': '筛选样例',
          'data-modal-autofocus': place === 'shell.overlay' || undefined,
          icon: h(IconSearchOutlineRegular, { size: 16 }), onChange: e => setValue(e.target.value) }),
        h(Button, { variant: 'primary', size: 'sm', disabled: !enabled,
          onClick: () => setCount(n => n + 1) }, '计数 ' + count), children),
      controls && h('div', { style: row },
        h(SegmentedControl, { id: base, label: '树种范围', options: choices, value: filter, onChange: setFilter }),
        h(Checkbox, { label: '倒序', checked: reverse, onChange: setReverse }),
        h('span', null, '允许计数'), h(Switch, { label: '允许计数', checked: enabled, onChange: setEnabled })),
      !compact && h('div', controls ? { role: 'tabpanel', id: base + '-' + filter + '-panel',
        'aria-labelledby': base + '-' + filter } : null,
        trees.length ? h('ul', { style: { margin: 0, padding: 0, listStyle: 'none' } },
          trees.map(x => h('li', { key: x, style: { paddingBlock: 8,
            borderBottom: 'var(--dsh-hairline-width) solid var(--dsw-alias-border-l2)' } }, x)))
          : h('span', { role: 'status', style: { color: 'var(--dsw-alias-label-secondary)' } }, '没有匹配的树种')))
  }
  const panel = (place, children, compact) => h(Probe, { place, key: place, compact }, children)
  return {
    inject: kind === 'main' ? ['slots', 'layout'] : ['slots'],
    apply(ctx) {
      function slot(name, options, Component, owner = ctx) {
        owner.effect(() => owner.slots.inject(name, () =>
          owner.slots.register({ name, ...options }, Component)))
      }
      register({ ctx, id, pkg, slot, icon, h, button, panel, useState, useEffect, Modal, Toast })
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
  side: function side({ ctx, id, pkg, slot, h, button, panel, useState, Toast }) {
    ctx.inject(['sidebarRightTabs', 'sidebarRight'], scope => {
      const right = scope.sidebarRight
      scope.effect(() => scope.sidebarRightTabs.register({ id: pkg, kind: id, title: () => '会话实验' }))
      slot('sidebar.right.pane.tab', { key: pkg }, () => panel('sidebar.right.pane.tab'), scope)
      slot('sidebar.right.pane.tab.title', { key: pkg }, () => h('span', null, '会话实验'), scope)
      function OpenTab() {
        const [notice, setNotice] = useState(0)
        return h('span', null, button('打开会话实验', () => {
          const target = right.commandTarget()
          if (!target) return setNotice(n => n + 1)
          setNotice(0)
          right.openTabFromTarget(id, target)
        }), notice > 0 && h(Toast, { key: notice, text: '请先选择工作区并打开会话', onDone: () => setNotice(0) }))
      }
      slot('sidebar.footer.action', { id, order: 50 }, OpenTab, scope)
    })
  },
  overlay: function overlay({ id, slot, h, button, panel, useState, useEffect, Modal }) {
    const events = new EventTarget()
    slot('sidebar.footer.action', { id, order: 55 }, () => button('弹层实验', () => events.dispatchEvent(new Event('show'))))
    function Overlay() {
      const [open, setOpen] = useState(false)
      useEffect(() => {
        const show = () => setOpen(true)
        events.addEventListener('show', show)
        return () => events.removeEventListener('show', show)
      }, [])
      const close = () => setOpen(false)
      return h(Modal, { open, onClose: close, title: '树种筛选', closeLabel: '关闭弹层',
        footer: button('完成', close) }, panel('shell.overlay'))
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
      client: { platform: 'web', inject: ['primitives', ...modules].map(x => '@deepseek-ai/dsh-client-ui-' + x) } },
  }
  writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest, null, 2) + '\n')
  writeFileSync(join(dir, 'cordis.patch.yml'), "- insert:\n    - id: " + id + "\n      name: '" + name + "'\n")
  writeFileSync(join(dir, 'index.js'), 'export function apply() {}\n')
  writeFileSync(join(dir, 'client.js'), 'window.__ModuleLoader__.load({\n  id: ' + JSON.stringify(name) +
    ',\n  factory: require => (' + panelFactory.toString() + ')(' + [kind, name, id].map(x => JSON.stringify(x)).join(', ') +
    ', require, ' + examples[kind].toString() + '),\n  meta: () => ({}),\n})\n')
}
