/**
 * Authentication middleware for Express routes.
 * Validates portal ID and verifies the portal has a stored OAuth token.
 *
 * Related files:
 *   - ../index.js: mounted on protected routes
 *   - ../models/oauth-token.js: token validation
 *   - ../models/settings.js: settings existence check
 */

const crypto = require('node:crypto');

/**
 * Middleware: require portal ID and verify it has a stored session.
 * Checks that the portal has either OAuth tokens or saved settings (for dev mode).
 * Sets req.portalId for downstream handlers.
 */
function requirePortalId(req, res, next) {
  const portalId = req.headers['x-portal-id'] || req.query.portalId || req.params.portalId;

  if (!portalId) {
    return res.status(400).json({ error: 'Portal ID is required' });
  }

  if (!/^[a-zA-Z0-9_-]+$/.test(portalId)) {
    return res.status(400).json({ error: 'Invalid portal ID format' });
  }

  // 2026-12-01 08:31 +03: production needs a signed session for THIS portal on every method (#1958).
  // Before, a portal id alone was enough: GET was open to all, and any installed portal id unlocked
  // send, login, logout and log delete. The session cookie is set only by the OAuth callback.
  if (process.env.NODE_ENV === 'production' && readSession(req) !== String(portalId)) {
    return res.status(401).json({ error: 'Authentication required', login: '/api/oauth/install' });
  }

  req.portalId = portalId;
  next();
}

// 2026-12-01 08:31 +03: signed portal session (cookie kwt_hs), key derived from the HubSpot client
// secret so no new server setting is needed (#1958).
const SESSION_COOKIE = 'kwt_hs';
const SESSION_DAYS = 7;

function sessionKey() {
  const secret = process.env.HUBSPOT_CLIENT_SECRET || '';
  return secret ? crypto.createHmac('sha256', secret).update('kwtsms-admin-session-v1').digest() : null;
}

function sign(payload, key) {
  return crypto.createHmac('sha256', key).update(payload).digest('base64url');
}

/** Cookie value "<portalId>.<expiry ms>.<hmac>" for a portal that just finished OAuth. */
function makeSession(portalId, now = Date.now()) {
  const key = sessionKey();
  if (!key) return null;
  const payload = `${portalId}.${now + SESSION_DAYS * 86400000}`;
  return `${payload}.${sign(payload, key)}`;
}

/** Set-Cookie header value for makeSession(). */
function sessionCookie(portalId) {
  const v = makeSession(portalId);
  return v ? `${SESSION_COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}` : null;
}

/** Set-Cookie header value that ends the session. */
function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

/** The portal id of a valid, unexpired session cookie, or null. */
function readSession(req, now = Date.now()) {
  const key = sessionKey();
  if (!key) return null;
  const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  if (!m) return null;
  const parts = m[1].split('.');
  if (parts.length !== 3) return null;
  const [pid, exp, mac] = parts;
  const want = Buffer.from(sign(`${pid}.${exp}`, key));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  if (!(Number(exp) > now)) return null;
  return pid;
}

/** Constant-time string comparison. */
function sameText(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/**
 * Middleware: accept only requests signed by HubSpot.
 * v3: base64 HMAC SHA-256 of method + URL + body + timestamp, at most 5 minutes old.
 * v2: hex SHA-256 of client secret + method + URL + body (what custom workflow actions send).
 * See: https://developers.hubspot.com/docs/apps/developer-platform/build-apps/authentication/request-validation
 *
 * Needs req.rawBody (set in index.js). Without a client secret, requests pass only outside production.
 */
function verifyHubSpotSignature(req, res, next) {
  const secret = process.env.HUBSPOT_CLIENT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV !== 'production') return next();
    console.error('HUBSPOT_CLIENT_SECRET not set in production, rejecting request');
    return res.status(401).json({ error: 'Authentication required' });
  }

  const body = req.rawBody ? req.rawBody.toString('utf8') : '';
  // Behind a proxy the app sees http, HubSpot signed the public https address
  const origins = new Set([`https://${req.get('host')}`, `${req.protocol}://${req.get('host')}`]);
  if (process.env.BASE_URL) origins.add(process.env.BASE_URL.replace(/\/+$/, ''));
  // HubSpot signs the query with these characters decoded
  const [path, ...query] = req.originalUrl.split('?');
  const url = query.length === 0 ? path
    : `${path}?${query.join('?').replace(/%(?:3A|2F|3F|40|21|24|27|28|29|2A|2C|3B)/gi, decodeURIComponent)}`;
  const sources = [...origins].map(o => `${req.method}${o}${url}${body}`);

  const v3 = req.headers['x-hubspot-signature-v3'];
  const timestamp = req.headers['x-hubspot-request-timestamp'];
  const fresh = /^\d+$/.test(timestamp || '') && Math.abs(Date.now() - Number(timestamp)) <= 5 * 60 * 1000;
  if (v3 && fresh && sources.some(s =>
    sameText(crypto.createHmac('sha256', secret).update(s + timestamp).digest('base64'), v3))) {
    return next();
  }

  const v2 = req.headers['x-hubspot-signature'];
  if (v2 && sources.some(s => sameText(crypto.createHash('sha256').update(secret + s).digest('hex'), v2))) {
    return next();
  }

  return res.status(401).json({ error: 'Authentication required' });
}

/**
 * Middleware for the CRM card: hubspot.fetch() adds portalId to the signed query.
 * Mount after verifyHubSpotSignature. A repeated portalId is refused: only HubSpot may name the portal.
 */
function requireCardPortal(req, res, next) {
  const { portalId } = req.query;
  if (typeof portalId !== 'string' || !/^\d+$/.test(portalId)) {
    return res.status(400).json({ error: 'Portal ID is required' });
  }
  req.portalId = portalId;
  next();
}

module.exports = { requireCardPortal, requirePortalId, verifyHubSpotSignature, makeSession, sessionCookie, clearSessionCookie, readSession };
