/**
 * Input sanitization middleware for Express.
 * Strips null bytes and trims strings in request body/query.
 *
 * Related files:
 *   - ../index.js: mounted as global middleware
 *   - error-handler.js: catches sanitization errors
 */

/**
 * Recursively strip null bytes and trim. No HTML encoding here: values go into SMS texts and API calls as typed,
 * and the pages show them as text only.
 * @param {*} value
 * @param {string} [key] - a password is never trimmed
 * @returns {*}
 */
function sanitizeValue(value, key) {
  if (typeof value === 'string') {
    const clean = value.replace(/\0/g, '');
    return key === 'password' ? clean : clean.trim();
  }
  if (Array.isArray(value)) return value.map(v => sanitizeValue(v));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, sanitizeValue(v, k)]));
  }
  return value;
}

/** Express middleware that sanitizes req.body and req.query. */
function sanitizeMiddleware(req, res, next) {
  if (req.body && typeof req.body === 'object') req.body = sanitizeValue(req.body);
  if (req.query && typeof req.query === 'object') req.query = sanitizeValue(req.query);
  next();
}

module.exports = { sanitizeMiddleware, sanitizeValue };
