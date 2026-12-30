/**
 * HubSpot calls: OAuth tokens, contact property, uninstall.
 * Uses the date-based endpoints; the v1 OAuth endpoints stop on 16 February 2027.
 * See: https://developers.hubspot.com/docs/api-reference/latest/authentication/manage-oauth-tokens
 *
 * Related files:
 *   - ../models/oauth-token.js: stored OAuth tokens
 *   - ../routes/oauth.js: exchangeCode
 *   - ../routes/workflow-action.js: getContactProperty
 *   - ../routes/settings.js: uninstallApp
 */

const { getTokens, saveTokens } = require('../models/oauth-token');

const API = 'https://api.hubapi.com';
const VERSION = '2026-09';
const TIMEOUT_MS = 15000;
const EARLY_MS = 60 * 1000; // refresh this long before the end of the 30 minutes

/** An answer from HubSpot that is not 2xx. The text never holds a token. */
class HubSpotError extends Error {
  constructor(what, httpStatus, status) {
    super(`${what}: HTTP ${httpStatus}${status ? ` ${status}` : ''}`);
    this.httpStatus = httpStatus;
    // HubSpot refuses the refresh token: the app was uninstalled (or the client id is not ours)
    this.notInstalled = status === 'BAD_REFRESH_TOKEN';
  }
}

async function call(what, path, options) {
  const res = await fetch(API + path, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HubSpotError(what, res.status, /^[A-Z_]{1,60}$/.test(data.status) ? data.status : '');
  return data;
}

const form = (what, path, fields) => call(what, `/oauth/${VERSION}/${path}`, {
  method: 'POST',
  body: new URLSearchParams({
    client_id: process.env.HUBSPOT_CLIENT_ID || '',
    client_secret: process.env.HUBSPOT_CLIENT_SECRET || '',
    ...fields
  })
});

function store(portalId, tokens, oldRefreshToken) {
  const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
  saveTokens(portalId, tokens.access_token, tokens.refresh_token || oldRefreshToken, expiresAt);
}

/**
 * Exchange the authorization code and store the tokens.
 * @returns {Promise<string>} the portal ID
 */
async function exchangeCode(code, redirectUri) {
  const tokens = await form('Token exchange', 'token', { grant_type: 'authorization_code', code, redirect_uri: redirectUri });
  const hubId = tokens.hub_id
    || (await form('Token check', 'token/introspect', { token_type_hint: 'access_token', token: tokens.access_token })).hub_id;
  if (!/^\d+$/.test(String(hubId))) throw new Error('Token exchange: no portal ID in the answer');
  store(String(hubId), tokens);
  return String(hubId);
}

const refreshing = new Map();

/**
 * A valid access token for the portal, refreshed when needed.
 * @returns {Promise<string>}
 */
async function getAccessToken(portalId) {
  const saved = getTokens(portalId);
  if (!saved) throw new Error('No HubSpot tokens for this portal');
  if (Date.parse(saved.expiresAt) - EARLY_MS > Date.now()) return saved.accessToken;

  // Calls at the same time share one refresh
  if (!refreshing.has(portalId)) {
    refreshing.set(portalId, form('Token refresh', 'token', { grant_type: 'refresh_token', refresh_token: saved.refreshToken })
      .then(tokens => {
        store(portalId, tokens, saved.refreshToken);
        return tokens.access_token;
      })
      .finally(() => refreshing.delete(portalId)));
  }
  return refreshing.get(portalId);
}

/**
 * Get a specific property value from a contact.
 *
 * @param {string} portalId
 * @param {string} contactId - HubSpot contact object ID
 * @param {string} propertyName - e.g., "mobilephone", "phone"
 * @returns {Promise<string|null>} the value, null when the contact has none; throws when HubSpot cannot be read
 */
async function getContactProperty(portalId, contactId, propertyName) {
  const token = await getAccessToken(portalId);
  const contact = await call('Contact read',
    `/crm/objects/${VERSION}/contacts/${encodeURIComponent(contactId)}?properties=${encodeURIComponent(propertyName)}`,
    { headers: { authorization: `Bearer ${token}` } });
  return contact.properties?.[propertyName] || null;
}

/** Uninstall the app from the portal. An app that is already gone counts as done. */
async function uninstallApp(portalId) {
  if (!getTokens(portalId)) return;
  try {
    const token = await getAccessToken(portalId);
    await call('Uninstall', `/appinstalls/${VERSION}/external-install`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` }
    });
  } catch (err) {
    if (!err.notInstalled) throw err;
  }
}

module.exports = { exchangeCode, getAccessToken, getContactProperty, uninstallApp };
