# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - Unreleased

### Added
- Error codes ERR035 to ERR037 (daily international limit, emoji, HTTPS required) are reported with the right severity.
- Optional HOST setting for the backend: HOST=127.0.0.1 keeps its port private behind a reverse proxy. Unset, it listens on all interfaces as before.
- Admin page and landing page follow the visitor's light or dark setting (colour tokens, dark values).
- Admin page works on phones.
- kwtSMS gateway integration.
- HubSpot workflow action "Send SMS via kwtSMS" .
- Contact card to send an SMS and see the contact's SMS history. The contact's mobile number is filled in.
- SMS logging.
- Test mode.
- Dashboard and help page.
- Integration name and version sent with requests.
- Workflow action outputs: SMS status, message ID, error and credits used.
- Uninstall and Delete Data on the admin page.

### Changed
- HubSpot sign-in uses the current OAuth endpoints. The old ones stop on 16 February 2027.
- The app asks for one permission only: read contacts.
- A failed SMS shows as failed in the workflow history. A connection problem is tried again for up to one hour.
- The Sender ID in the workflow action is a text field.
- When you remove the app inside HubSpot, the data stored in the app is deleted after 30 days. Install it again before that and it is kept. Your kwtSMS account and its messages stay.

### Fixed
- Send SMS on the contact card works with one click right after typing; before, it stayed grey until you left the message field.
- HubSpot access is renewed when it ends, so the phone property field works after the first 30 minutes.
- A repeated request from the contact card sends one SMS.
- Sending works again right after you buy credits.
- The admin page says it when kwtSMS refuses the saved login. Before, it still showed Connected.
- Bug fixes.

### Security
- Security fix.
