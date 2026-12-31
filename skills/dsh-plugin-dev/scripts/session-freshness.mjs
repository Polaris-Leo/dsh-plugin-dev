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

// Pass only newly observed candidates, or confirmed blank candidates when no new
// directory appeared. A missing file or pending write is not evidence of reuse.
export function probe(baseline, candidates) {
  if (!candidates.length) return 'WAIT'
  if (candidates.length !== 1) return 'BLOCKED'
  const [session] = candidates
  if (session.events.slice(1).some(e => !setup.has(e.type))) return 'BLOCKED'
  return identity(baseline, session)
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
