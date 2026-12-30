/**
 * Runs a send once per key. HubSpot repeats a call when our answer is late or lost; the repeat gets the first result.
 *
 * Related files:
 *   - ../models/workflow-callbacks.js: remembers the keys across restarts
 *   - ../routes/workflow-action.js, ../routes/card.js: callers
 */

const callbacks = require('../models/workflow-callbacks');

const done = new Map();
const MAX_DONE = 5000;

/**
 * @param {string|null} key - unique per send and portal; null sends without the guard
 * @param {() => Promise<object>} send
 * @returns {Promise<object>} the result of the first run
 */
function sendOnce(key, send) {
  if (!key) return send();
  if (done.has(key)) return done.get(key);

  // The database remembers the call across restarts
  const seen = callbacks.find(key);
  let sending;
  if (seen) {
    sending = Promise.resolve(seen.result || {
      success: false,
      unconfirmed: true,
      error: 'The send could not be confirmed. Check the SMS log or your kwtSMS account before sending again.'
    });
  } else {
    callbacks.claim(key);
    sending = send().then(r => {
      // Only a send that may have gone out blocks a repeat, so a corrected retry works
      if (r.success || r.unconfirmed) {
        callbacks.finish(key, r);
      } else {
        callbacks.release(key);
        done.delete(key);
      }
      return r;
    });
  }
  done.set(key, sending);
  if (done.size > MAX_DONE) done.delete(done.keys().next().value);
  return sending;
}

module.exports = { sendOnce };
