/**
 * CRM card routes, called by the SMS panel through hubspot.fetch().
 * Protected by HubSpot signature verification; the portal comes from the signed query.
 *
 * Related files:
 *   - ../middleware/auth.js: verifyHubSpotSignature, requireCardPortal
 *   - ../services/sms-engine.js: send orchestrator
 */

const express = require('express');
const router = express.Router();
const engine = require('../services/sms-engine');
const { getSettings } = require('../models/settings');
const { getLogsByContact } = require('../models/sms-log');
const { verifyHubSpotSignature, requireCardPortal } = require('../middleware/auth');
const { sendOnce } = require('../services/send-once');
const { smsLimiter } = require('../middleware/rate-limit');

router.use(verifyHubSpotSignature, requireCardPortal);

/** GET /api/card/contact/:contactId : gateway state and the contact's messages. */
router.get('/contact/:contactId', (req, res) => {
  const s = getSettings(req.portalId);
  res.json({
    gateway: {
      connected: Boolean(s && s.kwtsms_username),
      enabled: Boolean(s && s.gateway_enabled),
      testMode: s ? s.test_mode : true,
      balance: s ? s.balance : 0,
      senderId: s ? s.sender_id : ''
    },
    logs: getLogsByContact(req.portalId, req.params.contactId).map(l => ({
      id: l.id,
      message: l.message_text,
      status: l.status,
      testMode: Boolean(l.test_mode),
      createdAt: `${l.created_at.replace(' ', 'T')}Z`
    }))
  });
});

/** POST /api/card/contact/:contactId/send : { phone, message, requestId } */
router.post('/contact/:contactId/send', smsLimiter, async (req, res) => {
  const { phone, message, requestId } = req.body;
  if (typeof phone !== 'string' || !phone || typeof message !== 'string' || !message) {
    return res.status(400).json({ error: 'Phone number and message are required' });
  }
  // HubSpot repeats a request once when the connection fails: the same requestId sends once
  const key = typeof requestId === 'string' && /^[\w-]{8,64}$/.test(requestId) ? `${req.portalId}:card:${requestId}` : null;
  // Never answer 5xx here: HubSpot repeats such a request and the SMS could go out twice
  try {
    const r = await sendOnce(key, () => engine.send(req.portalId, phone, message, undefined, {
      source: 'crm_card',
      contactId: req.params.contactId
    }));
    res.json({ success: r.success, error: r.error });
  } catch (err) {
    console.error('Card send failed:', err.message);
    res.json({ success: false, error: 'The send could not be confirmed. Check the SMS log before sending again.' });
  }
});

module.exports = router;
