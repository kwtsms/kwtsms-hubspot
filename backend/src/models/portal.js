/**
 * Deletes everything stored for one portal.
 *
 * Related files:
 *   - ../routes/settings.js: "Uninstall and delete data"
 *   - ../services/sync.js: 30 days after the app is removed inside HubSpot
 */

const { getDatabase } = require('../config/database');

/** @param {string} portalId */
function deletePortalData(portalId) {
  const db = getDatabase();
  for (const table of ['settings', 'sms_log', 'activity_log', 'oauth_tokens']) {
    db.prepare(`DELETE FROM ${table} WHERE hubspot_portal_id = ?`).run(portalId);
  }
  db.prepare('DELETE FROM workflow_callbacks WHERE substr(callback_key, 1, ?) = ?').run(portalId.length + 1, `${portalId}:`);
}

module.exports = { deletePortalData };
