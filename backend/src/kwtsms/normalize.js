/**
 * Phone number normalization - re-exports official kwtsms-js normalize
 * with additional getMessageInfo() utility.
 *
 * Related files:
 *   - verify.js: local phone validation (runs after normalization)
 *   - clean.js: message text cleaning
 *   - engine.js: send orchestrator that uses all utilities
 */

const {
  normalizePhone,
  validatePhoneInput,
  validatePhoneFormat,
  findCountryCode,
  maskPhone,
  PHONE_RULES,
  COUNTRY_NAMES
} = require('kwtsms');

// A local number can start like a country code, so decide by length before validating.
function addCountryCode(phone, defaultCC) {
  if (typeof phone !== 'string' || phone.includes('@')) return phone;
  // A number written with + or 00 already has its country code.
  if (/^[^0-9\u0660-\u0669\u06F0-\u06F9]*(\+|[0\u0660\u06F0]{2})/.test(phone)) return phone;
  const digits = normalizePhone(phone);
  const maxLocal = defaultCC ? 9 : 8;
  return digits && digits.length <= maxLocal ? (defaultCC || '965') + digits : phone;
}

module.exports = {
  addCountryCode,
  normalizePhone,
  validatePhoneInput,
  validatePhoneFormat,
  findCountryCode,
  maskPhone,
  PHONE_RULES,
  COUNTRY_NAMES
};
