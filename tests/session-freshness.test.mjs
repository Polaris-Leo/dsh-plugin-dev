import assert from 'node:assert/strict'
import test from 'node:test'
import { probe, checkTurn, bindBlank } from '../skills/dsh-plugin-dev/scripts/session-freshness.mjs'

const baseline = { before: ['old'], since: 100, cwd: 'default', retry: false }
const fresh = { id: 'new', birth: 101, events: [
  { type: 'session', id: 'new', createdAt: 101, cwd: 'default', isSeeded: false, delegationDepth: 0 },
  { type: 'permission/preset' }
] }
const old = { id: 'old', birth: 9, events: [{ ...fresh.events[0], id: 'old', createdAt: 8 }, { type: 'session/end-seed' }] }
const turn = (s, time = 104) => ({ ...s, events: [...s.events,
  { type: 'turn/start', time }, { type: 'turn/end', data: { reason: { kind: 'completed' } } }
] })

test('reused blank cannot pass even with a correct answer, retry needs a different identity', () => {
  assert.equal(probe(baseline, [old]), 'REUSED_BLANK')
  assert.equal(checkTurn(baseline, old.id, turn(old)), 'RECREATE')
  const retry = { ...baseline, retry: true }
  assert.equal(probe(retry, [old]), 'BLOCKED')
  assert.equal(checkTurn(retry, old.id, turn(old)), 'BLOCKED')
  assert.equal(probe(retry, [fresh]), 'FRESH')
  assert.equal(checkTurn(retry, fresh.id, turn(fresh)), 'CHECK_READS')
})

test('pending creation, ambiguous sessions and a different selected ID cannot proceed', () => {
  assert.equal(probe(baseline, []), 'WAIT')
  assert.equal(probe(baseline, [old, fresh]), 'BLOCKED')
  assert.equal(checkTurn(baseline, old.id, turn(fresh)), 'BLOCKED')
  assert.equal(checkTurn(baseline, fresh.id, fresh), 'WAIT')
})

test('both timestamps, baseline, session header, ancestry and empty history are required', () => {
  for (const patch of [{ createdAt: 1 }, { cwd: 'project' }, { isSeeded: true }, { delegationDepth: 1 },
    { id: 'other' }, { type: 'other' }, { createdAt: '111' }]) {
    const s = { ...fresh, events: [{ ...fresh.events[0], ...patch }] }
    assert.equal(probe(baseline, [s]), 'BLOCKED')
    assert.equal(checkTurn(baseline, fresh.id, turn(s)), 'BLOCKED')
  }
  assert.equal(probe(baseline, [{ ...fresh, birth: 1 }]), 'BLOCKED')
  assert.equal(probe({ ...baseline, before: [fresh.id] }, [fresh]), 'BLOCKED')
  assert.equal(probe({ ...baseline, before: [] }, [old]), 'BLOCKED')
  assert.equal(probe(baseline, [turn(old)]), 'BLOCKED')
  assert.equal(probe(baseline, [{ ...old, events: [...old.events, { type: 'user/message' }] }]), 'BLOCKED')
})

test('never retry on older messages, unrelated turns, or an incomplete invocation', () => {
  assert.equal(checkTurn(baseline, old.id, turn(old, 45)), 'BLOCKED')
  assert.equal(checkTurn(baseline, old.id, turn(turn(old))), 'BLOCKED')
  const prior = { ...old, events: [...old.events, { type: 'user/message', data: { source: { kind: 'user' } } }] }
  assert.equal(checkTurn(baseline, old.id, turn(prior)), 'BLOCKED')
  const running = turn(old)
  running.events.pop()
  assert.equal(checkTurn(baseline, old.id, running), 'WAIT')
  running.events.push({ type: 'turn/end', data: { reason: { kind: 'cancelled' } } })
  assert.equal(checkTurn(baseline, old.id, running), 'BLOCKED')
})

const host = 'desktop-generation-1'
const local = session => ({ ...session, writers: [host] })
const external = session => ({ ...session, writers: ['other'] })

test('a single new file must not hide the reused Desktop blank', () => {
  for (const candidates of [[local(old), external(fresh)], [external(fresh), local(old)],
    [local(old), local(fresh)], [external(old), local(fresh)]]) {
    assert.deepEqual(bindBlank(baseline, candidates, host), { action: 'BLOCKED' })
  }
  assert.deepEqual(bindBlank(baseline, [external(fresh)], host), { action: 'BLOCKED' })
})

test('require positive Desktop ownership and exactly one writer before issuing a prompt', () => {
  for (const writers of [undefined, [], [''], ['other'], [host, 'other']]) {
    assert.equal(bindBlank(baseline, [{ ...fresh, writers }], host).action, 'BLOCKED')
  }
  assert.equal(bindBlank(baseline, [local(fresh)], '').action, 'BLOCKED')
  assert.equal(bindBlank(baseline, [], host).action, 'WAIT')
  assert.equal(bindBlank(baseline, [local(old)], host).action, 'REUSED_BLANK')
  assert.equal(bindBlank({ ...baseline, retry: true }, [local(old)], host).action, 'BLOCKED')
})

test('before send recheck the bound ID, writer generation, birth and empty history', () => {
  const { action, binding } = bindBlank(baseline, [local(fresh)], host)
  assert.equal(action, 'FRESH')
  assert.equal(bindBlank(baseline, [local(fresh)], host, binding).action, 'READY')
  const swapped = { ...fresh, id: 'swap', events: [{ ...fresh.events[0], id: 'swap' }] }
  for (const s of [swapped, turn(fresh), { ...fresh, birth: 105 },
    { ...fresh, events: [{ ...fresh.events[0], createdAt: 104 }] }]) {
    assert.equal(bindBlank(baseline, [local(s)], host, binding).action, 'BLOCKED')
  }
  assert.equal(bindBlank(baseline, [{ ...fresh, writers: ['replacement'] }], 'replacement', binding).action, 'BLOCKED')
  assert.equal(bindBlank(baseline, [local(fresh), external(old)], host, binding).action, 'BLOCKED')
  assert.equal(bindBlank(baseline, [], host, binding).action, 'BLOCKED')
})
