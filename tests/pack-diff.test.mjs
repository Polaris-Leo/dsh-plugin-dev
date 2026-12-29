import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../skills/dsh-plugin-dev/scripts/pack-diff.mjs', import.meta.url))
const baseline = {
  name: '@example/policy', version: '1.0.0', size: 350, unpackedSize: 520, entryCount: 4,
  files: [
    { path: 'package.json', size: 100 }, { path: 'lib/client.js', size: 400 },
    { path: 'cordis.patch.yml', size: 20 }, { path: 'old marker', size: 0 },
  ],
}

function compare(t, after, ...required) {
  const dir = mkdtempSync(join(tmpdir(), 'DSH pack '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'before.json'), JSON.stringify([baseline]))
  writeFileSync(join(dir, 'after.json'), JSON.stringify(after))
  return spawnSync(process.execPath, [cli, 'before.json', 'after.json', ...required], { cwd: dir, encoding: 'utf8' })
}

test('smaller archive exposes a missing DSH patch and a larger client', t => {
  const after = { ...baseline, version: '1.0.1', size: 320, unpackedSize: 550, entryCount: 3,
    files: [baseline.files[0], { path: 'lib/client.js', size: 450 }, { path: 'new marker', size: 0 }] }
  const result = compare(t, [after], 'lib/client.js', 'cordis.patch.yml')
  assert.equal(result.status, 1, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.deepEqual(report.packedBytes, { before: 350, after: 320, delta: -30 })
  assert.equal(report.unpackedBytes.delta, 30)
  assert.equal(report.entries.delta, -1)
  assert.deepEqual(report.missing, ['cordis.patch.yml'])
  assert.deepEqual(report.changes, [
    { path: 'lib/client.js', before: 400, after: 450, delta: 50 },
    { path: 'cordis.patch.yml', before: 20, after: null, delta: -20 },
    { path: 'old marker', before: 0, after: null, delta: 0 },
    { path: 'new marker', before: null, after: 0, delta: 0 },
  ])
})

test('identical inventories have no size or path changes', t => {
  const result = compare(t, [baseline], 'cordis.patch.yml')
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout).changes, [])
})

test('rejects ambiguous, inconsistent and unrelated inventories', t => {
  for (const after of [
    [], [baseline, baseline], [{ ...baseline, name: 'other' }],
    [{ ...baseline, size: -1 }], [{ ...baseline, unpackedSize: 519 }],
    [{ ...baseline, entryCount: 3 }], [{ ...baseline, files: [...baseline.files.slice(0, 3), { path: 'lib/client.js', size: 0 }] }],
  ]) {
    const result = compare(t, after)
    assert.equal(result.status, 2, result.stderr)
    assert.equal(result.stdout, '')
    assert.ok(result.stderr.trim())
  }
})
