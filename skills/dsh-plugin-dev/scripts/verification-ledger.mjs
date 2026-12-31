// One private directory per profile, workspace and managed skill. The caller
// verifies the installed snapshot and session. No UI or model I/O in this module.
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

function requireState(ok, reason = 'STALE_STAGE') {
  if (!ok) throw Object.assign(new Error(reason), { reason })
}

function digest(ticket) {
  requireState(typeof ticket === 'string' && ticket.length > 0)
  return createHash('sha256').update(ticket).digest('hex')
}

// Each successful transition is committed BEFORE the caller sees permission.
// Never steal an abandoned claim by timeout. The UI may already have acted.
export function coordinate(dir, item, mode, ticket, checked) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, 'verification.sqlite')
  const parent = lstatSync(dir)
  const stat = lstatSync(file, { throwIfNoEntry: false })
  requireState(realpathSync(dir) === dir && parent.isDirectory() && !(parent.mode & 0o077) &&
    (!stat || (stat.isFile() && stat.nlink === 1)), 'UNSAFE_LEDGER')
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA busy_timeout=8000; PRAGMA synchronous=FULL; BEGIN IMMEDIATE')
    db.exec(`CREATE TABLE IF NOT EXISTS checks (
      snapshot TEXT PRIMARY KEY, stage TEXT NOT NULL, owner TEXT, reused INTEGER NOT NULL,
      updated INTEGER NOT NULL, row_num INTEGER, lesson_key TEXT, reads INTEGER
    ) STRICT`)
    const key = digest(JSON.stringify([item.id, item.commit, item.tree]))
    const row = db.prepare('SELECT * FROM checks WHERE snapshot=?').get(key)
    function finish(value) {
      db.exec('COMMIT')
      return value
    }
    if (row?.stage === 'verified') {
      requireState(row.row_num > 0 && row.lesson_key && row.reads > 0, 'INVALID_RECEIPT')
      return finish({ action: 'ALREADY_VERIFIED', installed: item.commit,
        row: row.row_num, key: row.lesson_key, snapshotReads: row.reads, verifiedAt: row.updated })
    }
    if (mode === 'prepare') {
      if (row) return finish({ action: 'BUSY' })
      const grant = checked()
      requireState(grant.action === 'CREATE')
      db.prepare('INSERT INTO checks(snapshot,stage,owner,reused,updated) VALUES(?,?,?,?,?)')
        .run(key, 'created', digest(grant.ticket), 0, Date.now())
      return finish(grant)
    }
    requireState(row && row.owner === digest(ticket))
    const result = checked()
    function advance(stage, next, reused = row.reused) {
      db.prepare('UPDATE checks SET stage=?,owner=?,reused=?,updated=? WHERE snapshot=?')
        .run(stage, digest(next), reused, Date.now(), key)
      return finish(result)
    }
    if (mode === 'probe') {
      requireState(row.stage === 'created' || row.stage === 'retry')
      if (result.action === 'WAIT') return finish(result)
      const reused = result.action === 'REUSED_BLANK'
      requireState(result.action === 'FRESH' || (reused && row.stage === 'created'))
      return advance('bound', result.ticket, Number(reused))
    }
    if (mode === 'confirm') {
      requireState(row.stage === 'bound' && result.action === 'READY')
      return advance('input', ticket)
    }
    if (mode === 'send') {
      requireState(row.stage === 'input' && result.action === 'READY')
      db.prepare('UPDATE checks SET stage=?,updated=? WHERE snapshot=?').run('issued', Date.now(), key)
      return finish({ action: 'SEND_READY' })
    }
    requireState(mode === 'verify' && row.stage === 'issued')
    if (result.action === 'WAIT') return finish(result)
    if (result.action === 'RECREATE' && row.reused) return advance('retry', result.ticket)
    requireState(!row.reused && result.result === 'VERIFIED' && result.installed === item.commit &&
      result.exactEvidence === true && Number.isSafeInteger(result.row) && result.row > 0 &&
      typeof result.key === 'string' && result.key && Number.isSafeInteger(result.snapshotReads) &&
      result.snapshotReads > 0, 'INVALID_RECEIPT')
    db.prepare(`UPDATE checks SET stage='verified',owner=NULL,updated=?,row_num=?,lesson_key=?,
      reads=? WHERE snapshot=?`).run(Date.now(), result.row, result.key, result.snapshotReads, key)
    return finish(result)
  } finally {
    // Closing also rolls back any failed transition.
    db.close()
  }
}
