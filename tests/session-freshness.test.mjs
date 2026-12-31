import assert from 'node:assert/strict'
import test from 'node:test'
import { probe, checkTurn } from '../skills/dsh-plugin-dev/scripts/session-freshness.mjs'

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
