/**
 * Daily sync service: refreshes balance, sender IDs, and coverage
 * from kwtSMS API for all configured portals.
 *
 * Related files:
 *   - ../models/settings.js: reads/updates cached data
 *   - ../jobs/daily-sync.js: schedules this service
 *   - logger.js: activity logging
 */

const { KwtSMS } = require('kwtsms');
// 2026-11-05 14:59 +03: app token for the User-Agent, #939.
const { APP_NAME } = require('../kwtsms/app-name');
const { getDatabase } = require('../config/database');
const { decrypt } = require('../config/encryption');
const { updateBalance, updateSenderIds, updateCoverage, setLoginRefused } = require('../models/settings');
const { getAccessToken } = require('./hubspot');
const { deletePortalData } = require('../models/portal');
const { createLogger } = require('./logger');

/**
 * Sync balance, sender IDs, and coverage for a single portal.
 * Partial failures are logged but do not stop the sync.
 *
 * @param {string} portalId
 * @param {string} username - decrypted API username
 * @param {string} password - decrypted API password
 * @returns {Promise<{ success: boolean, balance?: number, errors: string[] }>}
 */
async function syncPortal(portalId, username, password) {
  const logger = createLogger(portalId);
  const errors = [];
  let balance = null;

  const sms = new KwtSMS(username, password, { testMode: false, logFile: '', appName: APP_NAME }); // 2026-11-05 14:59 +03: identify the integration, #939

  // Sync balance
  try {
    balance = await sms.balance();
    if (balance != null) {
      updateBalance(portalId, balance);
    } else {
      errors.push('Balance fetch returned null');
    }
  } catch (e) {
    errors.push(`Balance sync failed: ${e.message}`);
    logger.error('sync.syncPortal', 'Balance sync failed', { error: e.message });
  }

  // Sync sender IDs
  try {
    const result = await sms.senderids();
    if (result.result === 'OK' && result.senderids) {
      updateSenderIds(portalId, result.senderids);
      setLoginRefused(portalId, false);
    } else {
      errors.push(`SenderID fetch error: ${result.code || 'unknown'}`);
      if (result.code === 'ERR003') setLoginRefused(portalId, true);
    }
  } catch (e) {
    errors.push(`SenderID sync failed: ${e.message}`);
    logger.error('sync.syncPortal', 'SenderID sync failed', { error: e.message });
  }

  // Sync coverage
  try {
    const result = await sms.coverage();
    const prefixes = result.prefixes || result.coverage;
    if (result.result === 'OK' && prefixes) {
      updateCoverage(portalId, prefixes);
    } else {
      errors.push(`Coverage fetch error: ${result.code || 'unknown'}`);
    }
  } catch (e) {
    errors.push(`Coverage sync failed: ${e.message}`);
    logger.error('sync.syncPortal', 'Coverage sync failed', { error: e.message });
  }

  // Update last_sync timestamp
  const db = getDatabase();
  db.prepare("UPDATE settings SET last_sync = datetime('now'), updated_at = datetime('now') WHERE hubspot_portal_id = ?")
    .run(portalId);

  if (errors.length === 0) {
    logger.info('sync.syncPortal', 'Daily sync completed successfully', { balance });
  } else {
    logger.warn('sync.syncPortal', `Daily sync completed with ${errors.length} error(s)`, { errors, balance });
  }

  return { success: errors.length === 0, balance, errors };
}

/** True only when HubSpot refuses the refresh token. Any other problem does not stop the sync. */
async function isUninstalled(portalId) {
  try {
    await getAccessToken(portalId);
    return false;
  } catch (err) {
    return Boolean(err.notInstalled);
  }
}

const KEEP_DAYS = 30;

/**
 * A client who removes the app inside HubSpot expects the data to go: delete it 30 days after the
 * first sync that finds the app removed. A new install in that time keeps it (saveTokens clears the date).
 * @returns {Promise<Set<string>>} portals where the app is not installed
 */
async function deleteRemovedPortals(now = Date.now()) {
  const db = getDatabase();
  const rows = db.prepare('SELECT hubspot_portal_id AS id, removed_at FROM oauth_tokens').all();
  const removed = new Set();
  for (const row of rows) {
    try {
      if (await isUninstalled(row.id)) removed.add(row.id);
    } catch (e) {
      console.error(`Removal check failed for portal ${row.id}: ${e.message}`);
    }
  }
  // Every account refused at once points to a fault on our side, not to removals
  if (rows.length > 1 && removed.size === rows.length) {
    console.error(`HubSpot refused all ${rows.length} accounts: nothing deleted, check the app's client ID and secret`);
    return removed;
  }
  for (const row of rows.filter(r => removed.has(r.id))) {
    try {
      if (!row.removed_at) {
        db.prepare('UPDATE oauth_tokens SET removed_at = ? WHERE hubspot_portal_id = ?').run(new Date(now).toISOString(), row.id);
      } else if (now - Date.parse(row.removed_at) >= KEEP_DAYS * 86400000) {
        deletePortalData(row.id);
        console.log(`Portal ${row.id}: app removed ${KEEP_DAYS} days ago, stored data deleted`);
      }
    } catch (e) {
      console.error(`Data removal failed for portal ${row.id}: ${e.message}`);
    }
  }
  return removed;
}

/**
 * Run daily sync for all configured portals.
 * @returns {Promise<{ synced: number, failed: number }>}
 */
async function syncAll(now = Date.now()) {
  const db = getDatabase();
  const removed = await deleteRemovedPortals(now);
  const portals = db.prepare(`
    SELECT hubspot_portal_id, kwtsms_username, kwtsms_password
    FROM settings
    WHERE kwtsms_username != '' AND kwtsms_password != ''
  `).all();

  let synced = 0;
  let failed = 0;

  for (const portal of portals) {
    try {
      if (removed.has(portal.hubspot_portal_id)) {
        console.log(`Daily sync skipped for portal ${portal.hubspot_portal_id}: the app is not installed there`);
        continue;
      }
      const username = decrypt(portal.kwtsms_username);
      const password = decrypt(portal.kwtsms_password);
      const result = await syncPortal(portal.hubspot_portal_id, username, password);
      if (result.success) synced++;
      else failed++;
    } catch (e) {
      console.error(`Sync failed for portal ${portal.hubspot_portal_id}: ${e.message}`);
      failed++;
    }
  }

  console.log(`Daily sync complete: ${synced} synced, ${failed} failed`);
  return { synced, failed };
}

module.exports = { syncPortal, syncAll };
