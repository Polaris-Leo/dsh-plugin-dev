// Pure decisions for Desktop v4 session logs. The caller handles UI, authorization,
// snapshot checks, matching the unique prompt and checking actual read receipts.
const setup = new Set(['permission/preset', 'sandbox/mode', 'approval/policy', 'session/end-seed'])

function identity({ before, since, cwd, retry }, { id, birth, events }) {
  const header = events[0]
  if (!id || !cwd || !Array.isArray(before) || !Number.isSafeInteger(since) || !Number.isFinite(birth) ||
      header?.type !== 'session' || header.id !== id || header.cwd !== cwd ||
      header.isSeeded !== false || header.delegationDepth !== 0 ||
      !Number.isSafeInteger(header.createdAt) || birth <= 0 || header.createdAt <= 0) return 'BLOCKED'
  if (!before.includes(id) && birth >= since && header.createdAt >= since) return 'FRESH'
  if (retry === false && before.includes(id) && birth < since && header.createdAt < since) return 'REUSED_BLANK'
  return 'BLOCKED'
}

// Never prefer a new file over an existing live blank. The caller must include
// both in one observation, and stop on unknown ownership or unreadable logs.
export function probe(baseline, candidates) {
  if (!candidates.length) return 'WAIT'
  if (candidates.length !== 1) return 'BLOCKED'
  const [session] = candidates
  if (session.events.slice(1).some(e => !setup.has(e.type))) return 'BLOCKED'
  return identity(baseline, session)
}

// Supply an independently identified Desktop host generation, plus every
// candidate's observed lock writers. Never infer the host from the newest file.
// Re-run on a fresh observation before sending, with the original binding.
export function bindBlank(baseline, candidates, desktop, expected) {
  const blocked = { action: 'BLOCKED' }
  if (typeof desktop !== 'string' || !desktop.trim()) return blocked
  const action = probe(baseline, candidates)
  if (action === 'WAIT' && expected === undefined) return { action }
  if (action !== 'FRESH' && action !== 'REUSED_BLANK') return blocked
  const [{ id, birth, events, writers }] = candidates
  if (!Array.isArray(writers) || writers.length !== 1 || writers[0] !== desktop) return blocked
  const binding = { id, birth, createdAt: events[0].createdAt, desktop, action }
  if (expected === undefined) return { action, binding }
  if (!expected || Object.keys(binding).some(key => expected[key] !== binding[key])) return blocked
  return { action: 'READY' }
}

// Call only for the bound session. CHECK_READS is not an acceptance result.
export function checkTurn(baseline, bound, session) {
  if (session.id !== bound) return 'BLOCKED'
  const state = identity(baseline, session)
  if (state === 'BLOCKED') return state
  const starts = session.events.filter(e => e.type === 'turn/start')
  const ends = session.events.filter(e => e.type === 'turn/end')
  const messages = session.events.filter(e => e.type === 'user/message' && e.data?.source?.kind === 'user')
  if (messages.length > 1 || (messages.length && session.events.indexOf(messages[0]) < session.events.indexOf(starts[0]))) return 'BLOCKED'
  if (starts.length > 1 || ends.length > 1) return 'BLOCKED'
  if (!starts.length && !ends.length) return 'WAIT'
  const [start] = starts
  if (!Number.isSafeInteger(start?.time) || start.time < Math.max(baseline.since, session.events[0].createdAt)) return 'BLOCKED'
  if (!ends.length) return 'WAIT'
  if (session.events.indexOf(ends[0]) <= session.events.indexOf(start) ||
      ends[0].data?.reason?.kind !== 'completed') return 'BLOCKED'
  return state === 'FRESH' ? 'CHECK_READS' : 'RECREATE'
}
