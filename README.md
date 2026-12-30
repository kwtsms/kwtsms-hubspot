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
- **CRM Card**: SMS panel on contact records to send an SMS and see the message history. The contact's mobile number is filled in
- **Gateway Settings**: Log in with your kwtSMS API username and API password, choose the Sender ID
- **Phone Normalization**: Handles all input formats including Arabic digits, country prefixes, spaces, dashes
- **Message Cleaning**: Strips emojis, hidden characters, and HTML before sending
- **SMS Logging**: Every send, skip and failure, with its credits
- **Balance Monitoring**: Dashboard with your balance and the counts for today, this week and this month
- **Test Mode**: Test messages are queued but not delivered. Their credits are held until you delete them from the Sending Queue in your kwtsms.com account.
- **Arabic and English**: Write the SMS in either language. The app screens are in English
- **Daily Sync**: Automatic balance, sender ID, and coverage synchronization
- **Uninstall and Delete Data**: Removes the app from HubSpot and deletes everything we store for the account

## Requirements

- HubSpot account with Workflows. Ask HubSpot which of your plans include Workflows
- kwtSMS account with API access ([Sign up](https://www.kwtsms.com/cportal/signup/?utm_source=hubspot&utm_medium=readme&utm_campaign=integrations))
- An approved Sender ID on your kwtSMS account

## Installation

The app is free and hosted by kwtSMS. You pay only for SMS credits.

1. Open the [install link](https://hspot.kwtsms.com/api/oauth/install), sign in to HubSpot, choose your account and allow the app.
2. In the app admin page open **Settings**. Enter your API username and API password and click **Login**. They are on the API Information page of your kwtSMS account and are not your mobile number.
3. Choose **Active Sender ID** and **Default Country Code**, then click **Save**.
4. Switch **SMS Enabled** on. Keep **Test Mode** on for the first try.
5. In HubSpot open **Automation > Workflows** and create a workflow. Add the action **Send SMS via kwtSMS**, choose the phone property and write the message. Leave the Sender ID in the action empty: it then uses the one from Settings.
6. Turn the workflow on, enroll a test contact and open **Logs** to see the message.
7. Switch **Test Mode** off when you are ready to send. Delete the test messages from the Sending Queue in your kwtSMS account to get their credits back.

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
