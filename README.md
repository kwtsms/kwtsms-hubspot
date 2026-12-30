<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/readme-header-dark.png">
  <img alt="kwtSMS, works with HubSpot" src=".github/assets/readme-header-light.png">
</picture>

# kwtSMS, works with HubSpot

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg)](https://nodejs.org/)
[![HubSpot](https://img.shields.io/badge/HubSpot-2025.2-orange.svg)](https://developers.hubspot.com/)
[![kwtSMS](https://img.shields.io/badge/kwtSMS-Gateway-blue.svg)](https://www.kwtsms.com/)

SMS notifications for HubSpot CRM powered by [kwtSMS](https://www.kwtsms.com) gateway.

All kwtSMS integrations: [kwtsms.com/integrations](https://www.kwtsms.com/integrations/)

Send one-way A2P SMS messages to your HubSpot contacts from contact-based workflows and from the contact record.

## Features

- **Workflow Action**: "Send SMS via kwtSMS" action in HubSpot's workflow builder
- **CRM Card**: SMS panel on contact records to send an SMS and see the message history
- **Gateway Settings**: Enter your kwtSMS API login; the app checks it and shows your balance
- **Phone Normalization**: Handles all input formats including Arabic digits, country prefixes, spaces, dashes
- **Message Cleaning**: Strips emojis, hidden characters, and HTML before sending
- **SMS Logging**: Every send with its status, credits and message
- **Balance Monitoring**: Dashboard with balance and send statistics
- **Test Mode**: Test messages are queued but not delivered. Their credits are held until you delete them from the Sending Queue in your kwtsms.com account.
- **Arabic and English**: Write the SMS in either language. The app screens are in English
- **Daily Sync**: Automatic balance, sender ID, and coverage synchronization
- **Uninstall and Delete Data**: Removes the app from HubSpot and deletes everything we store for the account

## Requirements

- HubSpot CRM account (any tier)
- kwtSMS account with API access ([Sign up](https://www.kwtsms.com/cportal/signup/?utm_source=hubspot&utm_medium=readme&utm_campaign=integrations))
- A registered Sender ID on your kwtSMS account

## Installation

1. Open [hspot.kwtsms.com](https://hspot.kwtsms.com/) and click Install in HubSpot
2. Authorize the app with your HubSpot account
3. In Settings, enter your kwtSMS API username and password and click Login
4. Select your Sender ID and click Save
5. Turn on **SMS Enabled**. **Test Mode** is on at the start: turn it off to deliver messages
6. Create a contact-based workflow and add the "Send SMS via kwtSMS" action

## Configuration

### Gateway Setup

1. Log into your kwtSMS account at [kwtsms.com](https://www.kwtsms.com)
2. Navigate to API settings to get your API username and password
3. In the kwtSMS HubSpot app settings, enter these credentials
4. Click Login. The page shows your balance when the login is right

### Workflow result

The action returns the outputs SMS status, kwtSMS message ID, Error and Credits used, so a later step can branch on them.
When kwtSMS cannot be reached, HubSpot tries again for up to one hour. A repeated call never sends twice.

### Sender ID

Your Sender ID must be pre-approved by kwtSMS before use in production.
The default `KWT-SMS` sender is for testing only and should not be used in production.

To register a Sender ID, visit [kwtsms.com/sender-id-help.html](https://www.kwtsms.com/sender-id-help.html).

## Support

- Email: support@kwtsms.com
- Support Center: [kwtsms.com/support.html](https://www.kwtsms.com/support.html)
- FAQ: [kwtsms.com/faq/](https://www.kwtsms.com/faq/)
- Developer Docs: [kwtsms.com/developers.html](https://www.kwtsms.com/developers.html)

## License

MIT
