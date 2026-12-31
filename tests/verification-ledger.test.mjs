import test from 'node:test'
import assert from 'node:assert/strict'
import { realpathSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { coordinate } from '../skills/dsh-plugin-dev/scripts/verification-ledger.mjs'

const run = promisify(execFile)
const snapshot = { id: 'install-a', commit: '1'.repeat(40), tree: '2'.repeat(40) }
const done = { result: 'VERIFIED', installed: snapshot.commit, row: 17, key: 'example',
  workspace: 'default', skill: 'dsh-plugin-dev', snapshotReads: 1, exactEvidence: true }
function fixture(t) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'skill-ledger-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const step = (mode, token, action, ticket) => coordinate(dir, snapshot, mode, token,
    () => typeof action === 'string' ? { action, ticket } : action)
  return { dir, step }
}
const races = (dir, mode, ticket, action) => Promise.all(Array.from({ length: 8 }, async (_, i) => {
  const url = new URL('../skills/dsh-plugin-dev/scripts/verification-ledger.mjs', import.meta.url)
  const code = `import { coordinate } from ${JSON.stringify(url.href)}
    const [dir, snapshot, mode, ticket, action, i] = process.argv.slice(1)
    try {
      const result = coordinate(dir, JSON.parse(snapshot), mode, ticket,
        () => ({ action, ticket: 'worker-' + i }))
      console.log(result.action)
    } catch (e) { if (e.reason !== 'STALE_STAGE') throw e; console.log('STALE_STAGE') }`
  const { stdout } = await run(process.execPath, ['--input-type=module', '-e', code,
    dir, JSON.stringify(snapshot), mode, ticket, action, String(i)])
  return stdout.trim()
}))

test('one creation across processes, even after the winning process exits', async t => {
  const { dir, step } = fixture(t)
  const actions = await races(dir, 'prepare', '', 'CREATE')
  assert.equal(actions.filter(x => x === 'CREATE').length, 1)
  assert.equal(actions.filter(x => x === 'BUSY').length, 7)
  assert.deepEqual(step('prepare', '', 'CREATE', 'other'), { action: 'BUSY' })
  assert.throws(() => step('probe', 'other', 'FRESH', 'forged'))
})

test('one send permit, no replay, and a durable minimal receipt', async t => {
  const { dir, step } = fixture(t)
  const token = 'private-bound-ticket'
  step('prepare', '', 'CREATE', 'original-ticket')
  step('probe', 'original-ticket', 'WAIT')
  step('probe', 'original-ticket', 'FRESH', token)
  assert.throws(() => step('probe', 'original-ticket', 'FRESH', token))
  assert.throws(() => step('send', token, 'READY'))
  step('confirm', token, 'READY')
  const actions = await races(dir, 'send', token, 'READY')
  assert.equal(actions.filter(x => x === 'SEND_READY').length, 1)
  assert.equal(actions.filter(x => x === 'STALE_STAGE').length, 7)
  assert.throws(() => step('send', token, 'READY'))
  assert.equal(step('prepare', '', 'CREATE', 'new').action, 'BUSY')
  step('verify', token, 'WAIT')
  assert.throws(() => step('verify', token, { ...done, exactEvidence: false }))
  assert.throws(() => step('verify', token, 'RECREATE', 'other'))
  assert.equal(step('verify', token, done).result, 'VERIFIED')
  const prior = coordinate(dir, snapshot, 'prepare', '', () => assert.fail('must not run'))
  assert.equal(prior.action, 'ALREADY_VERIFIED')
  assert.equal(prior.row, 17)
  assert.equal(prior.ticket, undefined)
  assert.equal(readFileSync(join(dir, 'verification.sqlite')).includes(token), false)
  assert.equal(coordinate(dir, { ...snapshot, id: 'install-b' }, 'prepare', '',
    () => ({ action: 'CREATE', ticket: 'new' })).action, 'CREATE')
})

test('the same claim may authorize only one recovery from an old empty session', t => {
  const { step } = fixture(t)
  step('prepare', '', 'CREATE', 'initial')
  step('probe', 'initial', 'REUSED_BLANK', 'old')
  step('confirm', 'old', 'READY')
  step('send', 'old', 'READY')
  assert.throws(() => step('verify', 'old', done))
  step('verify', 'old', 'RECREATE', 'replacement')
  assert.throws(() => step('verify', 'old', 'RECREATE', 'duplicate'))
  assert.equal(step('prepare', '', 'CREATE', 'new').action, 'BUSY')
  assert.throws(() => step('probe', 'replacement', 'REUSED_BLANK', 'old'))
  step('probe', 'replacement', 'FRESH', 'new')
  step('confirm', 'new', 'READY')
  step('send', 'new', 'READY')
  assert.equal(step('verify', 'new', done).result, 'VERIFIED')
})

test('a damaged database does not authorize a new invocation', t => {
  const { dir, step } = fixture(t)
  writeFileSync(join(dir, 'verification.sqlite'), 'invalid')
  assert.throws(() => step('prepare', '', 'CREATE', 'bad'))
})

test('process death rolls back uncommitted input and preserves an issued permit', async t => {
  const { dir, step } = fixture(t)
  step('prepare', '', 'CREATE', 'first')
  step('probe', 'first', 'FRESH', 'bound')
  const url = new URL('../skills/dsh-plugin-dev/scripts/verification-ledger.mjs', import.meta.url)
  const code = `import { coordinate } from ${JSON.stringify(url.href)}
    const [dir, snapshot, phase] = process.argv.slice(1)
    coordinate(dir, JSON.parse(snapshot), phase, 'bound', () => {
      if (phase === 'confirm') process.exit(19)
      return { action: 'READY' }
    })
    process.exit(20)`
  const crash = (phase, exitCode) => assert.rejects(run(process.execPath, ['--input-type=module',
    '-e', code, dir, JSON.stringify(snapshot), phase]), e => e.code === exitCode)
  await crash('confirm', 19)
  assert.equal(step('confirm', 'bound', 'READY').action, 'READY')
  await crash('send', 20)
  assert.throws(() => step('send', 'bound', 'READY'))
  assert.equal(step('prepare', '', 'CREATE', 'again').action, 'BUSY')
  assert.equal(step('verify', 'bound', done).result, 'VERIFIED')
})
