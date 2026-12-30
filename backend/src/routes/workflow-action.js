/**
 * Workflow action route: handles HubSpot workflow POST callbacks.
 * This is the actionUrl that HubSpot calls when a "Send SMS" workflow step executes.
 * Protected by HubSpot signature verification.
 *
 * Related files:
 *   - ../services/sms-engine.js: send orchestrator
 *   - ../middleware/auth.js: HubSpot signature verification
 *   - ../services/hubspot.js: HubSpot API helper
 *   - ../services/send-once.js: a repeated call sends once
 */

const express = require('express');
const router = express.Router();
const { send } = require('../services/sms-engine');
const { verifyHubSpotSignature } = require('../middleware/auth');
const { getContactProperty } = require('../services/hubspot');
const { sendOnce } = require('../services/send-once');

// Apply HubSpot signature verification to all workflow action routes
router.use(verifyHubSpotSignature);

// Certainly not sent and worth another try: no connection, queue full, same number again within 15 seconds
const RETRY_CODES = new Set(['NETWORK', 'ERR013', 'ERR028']);
const RETRY_AFTER_MS = 60 * 1000;
const RETRY_FOR_MS = 60 * 60 * 1000; // HubSpot itself would repeat for up to 3 days, too late for an SMS
const firstTry = new Map();
const MAX_TRIES_KEPT = 5000;

/** Workflow answer. HubSpot takes any 2xx as success unless hs_execution_state says otherwise. */
function answer(res, status, { msgId = '', error = '', pointsCharged = 0 } = {}) {
  res.status(200).json({
    outputFields: {
      status,
      msgId: String(msgId),
      error,
      pointsCharged,
      hs_execution_state: status === 'sent' ? 'SUCCESS' : 'FAIL_CONTINUE'
    }
  });
}

/** True while a failed send may be tried again by HubSpot. */
function mayRetry(key, result) {
  if (!key || result.success || result.unconfirmed || !RETRY_CODES.has(result.errorCode)) return false;
  if (!firstTry.has(key)) {
    firstTry.set(key, Date.now());
    if (firstTry.size > MAX_TRIES_KEPT) firstTry.delete(firstTry.keys().next().value);
  }
  return Date.now() - firstTry.get(key) < RETRY_FOR_MS;
}

/**
 * POST /api/workflow-action/send-sms
 * Called by HubSpot when a workflow with "Send SMS via kwtSMS" action executes.
 *
 * HubSpot sends the selected property NAME (e.g., "mobilephone"), not the value.
 * We must fetch the actual phone number from the contact record via HubSpot API.
 */
router.post('/send-sms', async (req, res) => {
  try {
    const payload = req.body;

    // Extract portal ID from HubSpot payload
    const portalId = String(
      payload.origin?.portalId || payload.portalId || req.headers['x-portal-id'] || ''
    );

    if (!portalId) {
      return res.status(400).json({ error: 'Portal ID missing from workflow payload' });
    }

    // Card requests carry the signed portal in the query; they may not name another one in the body
    if (req.query.portalId !== undefined && req.query.portalId !== portalId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Extract input fields
    const inputFields = payload.inputFields || payload.fields || {};
    const message = inputFields.message || '';
    const senderId = inputFields.sender_name || inputFields.sender_id || undefined;

    // phone_number field uses OBJECT_PROPERTY - HubSpot resolves the actual value
    // phone_property is the old deprecated static field (property name)
    let phone = inputFields.phone_number || '';

    // Fallback: if phone_number is empty but phone_property has a value,
    // try to fetch from HubSpot API (backwards compatibility)
    if (!phone && inputFields.phone_property) {
      const contactId = String(payload.object?.objectId || '');
      if (contactId) {
        try {
          phone = await getContactProperty(portalId, contactId, inputFields.phone_property) || '';
        } catch (err) {
          console.error('Contact read failed:', err.message);
          return answer(res, 'failed', { error: 'HubSpot did not give the contact phone number. Use the Phone number field of the action.' });
        }
      }
    }

    if (!phone) {
      return answer(res, 'skipped', { error: 'No phone number provided' });
    }

    if (!message) {
      return answer(res, 'skipped', { error: 'No message provided' });
    }

    // Extract contact ID from enrolled object
    const contactId = String(payload.object?.objectId || '');

    // Send SMS through the engine
    const key = payload.callbackId ? `${portalId}:${payload.callbackId}` : null;
    const result = await sendOnce(key, () => send(portalId, phone, message, senderId, {
      source: 'workflow_action',
      contactId
    }));

    if (mayRetry(key, result)) {
      // HubSpot reads this Retry-After in milliseconds
      return res.status(429).set('Retry-After', String(RETRY_AFTER_MS)).json({ error: result.error });
    }
    firstTry.delete(key);

    const id = Array.isArray(result.msgId) ? result.msgId.join(',') : result.msgId;
    answer(res, result.success ? 'sent' : result.unconfirmed ? 'unconfirmed' : 'failed', { ...result, msgId: id || '' });
  } catch (err) {
    console.error('Workflow action error:', err.message);
    answer(res, 'error', { error: 'Internal error processing SMS' });
  }
});

module.exports = router;
