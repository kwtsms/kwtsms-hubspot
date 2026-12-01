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

/**
 * Middleware: verify HubSpot request signature (v3).
 * HubSpot signs workflow action callbacks with X-HubSpot-Signature-v3.
 * See: https://developers.hubspot.com/docs/api/webhooks#request-signatures
 *
 * In development mode, signature verification is skipped if CLIENT_SECRET is not set.
 */
function verifyHubSpotSignature(req, res, next) {
  const clientSecret = process.env.HUBSPOT_CLIENT_SECRET;

  // Skip verification in dev if no secret configured
  if (!clientSecret) {
    if (process.env.NODE_ENV === 'production') {
      console.error('HUBSPOT_CLIENT_SECRET not set in production, rejecting request');
      return res.status(401).json({ error: 'Authentication required' });
    }
    return next();
  }

  const signatureHeader = req.headers['x-hubspot-signature-v3'] || req.headers['x-hubspot-signature'];
  const timestamp = req.headers['x-hubspot-request-timestamp'];

  if (!signatureHeader) {
    // No signature header means request is not from HubSpot
    // Allow in dev for manual testing, reject in production
    if (process.env.NODE_ENV === 'production') {
      return res.status(401).json({ error: 'Authentication required' });
    }
    return next();
  }

  // Reject requests older than 5 minutes to prevent replay attacks
  if (timestamp) {
    const requestTime = parseInt(timestamp, 10);
    const now = Date.now();
    if (Math.abs(now - requestTime) > 5 * 60 * 1000) {
      return res.status(401).json({ error: 'Request expired' });
    }
  }

  // v3 signature: HMAC SHA-256 of (method + url + body + timestamp)
  try {
    const rawBody = JSON.stringify(req.body);
    const sourceString = `POST${req.protocol}://${req.get('host')}${req.originalUrl}${rawBody}${timestamp || ''}`;
    const hash = crypto.createHmac('sha256', clientSecret).update(sourceString).digest('base64');

    if (hash === signatureHeader) {
      return next();
    }

    // Try v1 signature format as fallback: SHA-256 of (clientSecret + body)
    const v1Source = clientSecret + rawBody;
    const v1Hash = crypto.createHash('sha256').update(v1Source).digest('hex');
    if (v1Hash === signatureHeader) {
      return next();
    }

    if (process.env.NODE_ENV === 'production') {
      return res.status(401).json({ error: 'Invalid signature' });
    }
    // In dev, warn but allow
    console.warn('HubSpot signature mismatch (dev mode, allowing)');
    next();
  } catch (err) {
    console.error('Signature verification error:', err.message);
    if (process.env.NODE_ENV === 'production') {
      return res.status(401).json({ error: 'Authentication required' });
    }
    next();
  }
}

module.exports = { requirePortalId, verifyHubSpotSignature, makeSession, sessionCookie, readSession };
