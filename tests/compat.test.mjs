import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawnSync, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../skills/dsh-plugin-dev/scripts/check-compat.mjs', import.meta.url))
const range = '>=0.4.0-rc.1 <0.5.0-0'
const tool = '@deepseek-ai/dsh-tools'
const base = { name: 'demo', version: '1.0.0', engines: { dsh: range, node: '>=22' },
  dsh: { bundle: { patch: './cordis.patch.yml' } }, peerDependencies: { [tool]: range } }

function setup(t, version = '0.4.0-rc.1') {
  const root = mkdtempSync(join(tmpdir(), 'DSH preflight '))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  function put(name, value) {
    const path = join(root, name, 'package.json')
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, JSON.stringify(value))
    return path
  }
  put('node_modules/@deepseek-ai/dsh', { name: '@deepseek-ai/dsh', version, engines: { node: '^24.22.3 || >=26.13.1' } })
  put('node_modules/' + tool, { name: tool, version })
  const run = (...args) => {
    const r = spawnSync(process.execPath, [cli, '--runtime', root, '--json', ...args], { encoding: 'utf8' })
    assert.ok(r.stdout, r.stderr)
    return { status: r.status, ...JSON.parse(r.stdout) }
  }
  return { root, put, run }
}

test('reads source and archive without executing a plugin and checks missing patch files', t => {
  const { root, put, run } = setup(t)
  const pkg = put('package', { ...base, scripts: { install: 'exit 1' } })
  const archive = join(root, 'example 1.tgz')
  const pack = () => execFileSync('tar', ['-czf', archive, '-C', root, 'package'])
  const check = () => run('--node-version', '24.22.3', pkg, archive)
  pack()
  assert.equal(check().status, 1)
  writeFileSync(join(root, 'package/cordis.patch.yml'), '- insert: []')
  pack()
  const out = check()
  assert.equal(out.status, 0)
  assert.equal(out.plugins.length, 2)
  assert.ok(out.ok)
})

test('checks actual peer versions, old ranges, wrong runtime and Node independently', t => {
  const { put, run } = setup(t)
  const f = put('bad', { ...base, engines: { dsh: '>=0.3.0-rc.1 <0.5.0-0' }, peerDependencies: { [tool]: '^0.3.0' } })
  const out = run('--node-version', '24.15.0', '--expect-dsh', '0.4.0', f)
  assert.equal(out.status, 1)
  assert.deepEqual(out.errors.map(e => e.field).sort(), ['runtime.dsh', 'runtime.node'])
  assert.deepEqual(out.plugins[0].errors.map(e => e.field).sort(), ['engines.dsh','peerDependencies.' + tool])
})

for (const version of ['0.3.0-rc.5','0.4.0-rc.0','0.4.0-rc.1','0.4.0','0.4.1-rc.1','0.5.0-rc.1','0.5.0']) {
  test('normal prerelease rules for ' + version, t => {
    const { put, run } = setup(t, version)
    const out = run('--node-version', '24.22.3', put('bundle', base))
    assert.equal(out.ok, ['0.4.0-rc.1','0.4.0'].includes(version))
  })
}

test('missing required peer fails, absent optional peer warns, comparison continues', t => {
  const { put, run } = setup(t)
  const required = { ...base, peerDependencies: { extra: '*' } }
  const optional = { ...required, peerDependenciesMeta: { extra: { optional: true } } }
  const out = run('--node-version', '24.22.3', put('required', required), put('optional', optional))
  assert.equal(out.status, 1)
  assert.equal(out.plugins[0].errors.length, 1)
  assert.equal(out.plugins[1].errors.length, 0)
  assert.equal(out.plugins[1].warnings.length, 1)
})

test('invalid archives and paths fail without losing valid inputs', t => {
  const { run, put } = setup(t)
  const out = run('--node-version', '24.22.3', 'missing.tgz', put('bad', { ...base, dsh: { bundle: { patch: '../outside' } } }))
  assert.equal(out.status, 1)
  assert.ok(out.plugins.every(row => row.errors.length))
})
