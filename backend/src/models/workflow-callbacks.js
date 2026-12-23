/**
 * Workflow callbacks already handled, so a repeated HubSpot call does not send twice after a restart.
 *
 * Related files:
 *   - ../routes/workflow-action.js: claims before sending, stores the result after
 */

const { normalizePhone } = require('kwtsms');
const { getDatabase } = require('../config/database');

// The guard must never turn a send into an error: a database problem is only logged
function safely(fn) {
  try {
    return fn(getDatabase());
  } catch (err) {
    console.error('Workflow callback store:', err.message);
    return null;
  }
}

/** @returns {{ result: object|null }|null} null when the key was never claimed */
function find(key) {
  return safely(db => {
    const row = db.prepare('SELECT result FROM workflow_callbacks WHERE callback_key = ?').get(key);
    return row ? { result: row.result ? JSON.parse(row.result) : null } : null;
  });
}

function claim(key) {
  safely(db => {
    db.prepare("DELETE FROM workflow_callbacks WHERE created_at < datetime('now', '-7 days')").run();
    db.prepare('INSERT OR IGNORE INTO workflow_callbacks (callback_key) VALUES (?)').run(key);
  });
}

function finish(key, result) {
  // Rejected numbers are kept masked; their reason text can quote the number, so it is dropped
  const stored = result.rejected
    ? { ...result, rejected: result.rejected.map(r => ({ phone: `***${normalizePhone(String(r.phone)).slice(-3)}` })) }
    : result;
  safely(db => db.prepare('UPDATE workflow_callbacks SET result = ? WHERE callback_key = ?')
    .run(JSON.stringify(stored), key));
}

function release(key) {
  safely(db => db.prepare('DELETE FROM workflow_callbacks WHERE callback_key = ?').run(key));
}

module.exports = { find, claim, finish, release };
