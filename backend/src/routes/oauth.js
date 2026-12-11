/**
 * HubSpot OAuth 2.0 flow handlers.
 * Handles app installation authorization and token management.
 *
 * Related files:
 *   - ../models/oauth-token.js: token storage
 *   - ../middleware/auth.js: token validation
 */

const crypto = require('crypto');
const express = require('express');
const router = express.Router();

// OAuth state (RFC 6749 10.12): a random value in a short-lived cookie, echoed by HubSpot and checked on the callback,
// so a callback started by someone else's link is refused.
const STATE_COOKIE = 'kwtsms_oauth_state';

function stateMatches(req) {
  const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${STATE_COOKIE}=([a-f0-9]{32})(?:;|$)`));
  const got = Buffer.from(String(req.query.state || ''));
  const want = Buffer.from(m ? m[1] : '');
  return want.length === 32 && got.length === want.length && crypto.timingSafeEqual(got, want);
}

const CLIENT_ID = process.env.HUBSPOT_CLIENT_ID;
const CLIENT_SECRET = process.env.HUBSPOT_CLIENT_SECRET;
const REDIRECT_URI = process.env.HUBSPOT_REDIRECT_URI || 'http://localhost:3001/api/oauth/callback';
const SCOPES = [
  'oauth',
  'crm.objects.contacts.read',
  'crm.objects.contacts.write',
  'crm.objects.deals.read'
].join(' ');

/**
 * GET /api/oauth/install
 * Redirects to HubSpot OAuth authorization page.
 */
router.get('/install', (req, res) => {
  if (!CLIENT_ID) {
    return res.status(500).json({ error: 'OAuth not configured' });
  }

  const state = crypto.randomBytes(16).toString('hex');
  res.setHeader('Set-Cookie', `${STATE_COOKIE}=${state}; Path=/api/oauth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);

  const authUrl = `https://app.hubspot.com/oauth/authorize`
    + `?client_id=${encodeURIComponent(CLIENT_ID)}`
    + `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`
    + `&scope=${encodeURIComponent(SCOPES)}`
    + `&state=${state}`;

  res.redirect(authUrl);
});

/**
 * GET /api/oauth/callback
 * Handles OAuth authorization code exchange for tokens.
 */
router.get('/callback', async (req, res) => {
  const { code } = req.query;

  if (!code) {
    return res.status(400).json({ error: 'Authorization code missing' });
  }

  const stateOk = stateMatches(req);
  res.setHeader('Set-Cookie', `${STATE_COOKIE}=; Path=/api/oauth; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  if (!stateOk) {
    return res.status(400).json({ error: 'Install link expired or not started here. Start again from the Install button.' });
  }

  if (!CLIENT_ID || !CLIENT_SECRET) {
    return res.status(500).json({ error: 'OAuth not configured' });
  }

  try {
    const { Client } = require('@hubspot/api-client');
    const hubspotClient = new Client();

    const tokenResponse = await hubspotClient.oauth.tokensApi.create(
      'authorization_code',
      code,
      REDIRECT_URI,
      CLIENT_ID,
      CLIENT_SECRET
    );

    // Get portal ID from access token info
    const tokenInfo = await hubspotClient.oauth.accessTokensApi.get(tokenResponse.accessToken);
    const portalId = String(tokenInfo.hubId);

    // Save tokens
    const oauthTokens = require('../models/oauth-token');
    const expiresAt = new Date(Date.now() + tokenResponse.expiresIn * 1000).toISOString();
    oauthTokens.saveTokens(portalId, tokenResponse.accessToken, tokenResponse.refreshToken, expiresAt);

    // Initialize settings for this portal if not exist
    const settings = require('../models/settings');
    const existing = settings.getSettings(portalId);
    if (!existing) {
      settings.upsertSettings(portalId, { test_mode: true });
    }

    // 2026-12-01 08:31 +03: OAuth proves the user installed the app in this portal: give the browser a
    // signed session for it and open our settings page (the API now refuses calls without it), #1958.
    const cookie = require('../middleware/auth').sessionCookie(portalId);
    if (cookie) res.append('Set-Cookie', cookie); // next to the cleared state cookie
    res.redirect(`/admin.html?portalId=${encodeURIComponent(portalId)}`);
  } catch (err) {
    console.error('OAuth callback error:', err.message);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

module.exports = router;
