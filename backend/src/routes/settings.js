/**
 * Settings API routes: gateway configuration CRUD.
 *
 * Related files:
 *   - ../models/settings.js: data access
 *   - ../services/sms-engine.js: testGateway, loginAndSync
 *   - ../middleware/auth.js: portal ID validation
 */

const express = require('express');
const router = express.Router({ mergeParams: true });

// Another site can post a form with the visitor's cookie, but not with this content type
router.use((req, res, next) => {
  if (req.method === 'GET' || (req.headers['content-type'] || '').startsWith('application/json')) return next();
  res.status(415).json({ error: 'Send this request as application/json.' });
});
const { getSettingsMasked, upsertSettings, setLoginRefused } = require('../models/settings');
const { deletePortalData } = require('../models/portal');
const { uninstallApp } = require('../services/hubspot');
const { clearSessionCookie } = require('../middleware/auth');
const { testGateway, loginAndSync } = require('../services/sms-engine');

/**
 * GET /api/settings/:portalId
 * Returns settings with credentials masked.
 */
router.get('/', (req, res) => {
  const settings = getSettingsMasked(req.portalId);
  if (!settings) {
    return res.json({
      gateway_enabled: false,
      test_mode: true,
      debug_logging: false,
      balance: 0,
      sender_id: 'KWT-SMS',
      available_sender_ids: [],
      coverage: []
    });
  }
  res.json(settings);
});

/**
 * POST /api/settings/:portalId
 * Update settings (excluding credentials, use /login for that).
 */
router.post('/', (req, res) => {
  const allowed = ['sender_id', 'gateway_enabled', 'test_mode', 'debug_logging', 'default_country_code'];
  const data = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      data[key] = req.body[key];
    }
  }

  const updated = upsertSettings(req.portalId, data);
  res.json({
    success: true,
    settings: {
      ...updated,
      kwtsms_username: updated.kwtsms_username ? '****' : '',
      kwtsms_password: updated.kwtsms_password ? '****' : ''
    }
  });
});

/**
 * Text for a failed login. A connection problem must not read as a wrong password.
 * @param {string} reason error text from kwtsms-js verify()
 */
function loginErrorText(reason) {
  const text = String(reason || '');
  // The library's text for a wrong login names environment variables, which are not used here.
  if (!text || text === 'Invalid credentials' || text.includes('KWTSMS_USERNAME')) {
    return 'Invalid credentials. Check your API username and password.';
  }
  if (/network|timeout|timed out|fetch failed|ECONN|ENOTFOUND|HTTP 5|JSON|empty response/i.test(text)) {
    return 'Could not connect to kwtSMS. Your login was not checked. Try again in a minute.';
  }
  return 'Login failed. ' + text;
}

/**
 * POST /api/settings/:portalId/test-gateway
 * Test kwtSMS connection with provided credentials. Does NOT save.
 */
router.post('/test-gateway', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const result = await testGateway(username, password);
  if (result.success) {
    res.json({ success: true, balance: result.balance });
  } else {
    res.status(400).json({ success: false, error: loginErrorText(result.error) });
  }
});

/**
 * POST /api/settings/:portalId/login
 * Validate credentials, save them, sync senderids + coverage.
 */
router.post('/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const result = await loginAndSync(req.portalId, username, password);
  if (result.success) {
    res.json({
      success: true,
      balance: result.balance,
      senderIds: result.senderIds,
      coverage: result.coverage
    });
  } else {
    res.status(400).json({ success: false, error: loginErrorText(result.error) });
  }
});

/**
 * POST /api/settings/:portalId/sync
 * Reload balance, sender IDs, and coverage using stored credentials.
 */
router.post('/sync', async (req, res) => {
  const settings = require('../models/settings').getSettings(req.portalId);
  if (!settings || !settings.kwtsms_username) {
    return res.status(400).json({ error: 'Gateway not configured' });
  }

  const result = await loginAndSync(req.portalId, settings.kwtsms_username, settings.kwtsms_password);
  if (result.success) {
    res.json({
      success: true,
      balance: result.balance,
      senderIds: result.senderIds,
      coverage: result.coverage
    });
  } else {
    if (result.refused) setLoginRefused(req.portalId, true);
    res.status(400).json({ success: false, error: result.error || 'Sync failed' });
  }
});

/**
 * POST /api/settings/:portalId/logout
 * Clear gateway credentials and disable gateway.
 */
router.post('/logout', (req, res) => {
  upsertSettings(req.portalId, {
    kwtsms_username: '',
    kwtsms_password: '',
    gateway_enabled: false,
    balance: 0,
    available_sender_ids: [],
    coverage: []
  });
  setLoginRefused(req.portalId, false);
  res.json({ success: true });
});

/**
 * POST /api/settings/:portalId/uninstall
 * Uninstall the app from HubSpot, then delete everything stored for the portal.
 */
router.post('/uninstall', async (req, res) => {
  try {
    await uninstallApp(req.portalId);
  } catch (err) {
    console.error('Uninstall failed:', err.message);
    return res.status(502).json({ error: 'HubSpot did not uninstall the app. Nothing was deleted. Try again in a moment.' });
  }
  deletePortalData(req.portalId);
  res.setHeader('Set-Cookie', clearSessionCookie());
  res.json({ success: true });
});

module.exports = router;
