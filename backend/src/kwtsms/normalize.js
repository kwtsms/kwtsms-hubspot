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
