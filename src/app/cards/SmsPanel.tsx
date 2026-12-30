/**
 * CRM Card: SMS Panel on contact records.
 * Shows gateway status, send form, and SMS history for the contact.
 *
 * Related files:
 *   - sms-panel-hsmeta.json: card configuration
 *   - backend/src/routes/card.js: gateway state, history, send
 */

import { hubspot } from '@hubspot/ui-extensions';
import {
  Text,
  Button,
  Input,
  TextArea,
  Flex,
  Divider,
  StatusTag,
  Alert,
  Link,
  EmptyState,
  LoadingSpinner
} from '@hubspot/ui-extensions';
import { useState, useEffect, useRef } from 'react';

const API = 'https://hspot.kwtsms.com/api/card/contact/';
// Signs the user in through HubSpot, then opens the settings page
const SETTINGS = 'https://hspot.kwtsms.com/api/oauth/install';

// Main entry point
hubspot.extend(({ context, actions }) => (
  <SmsPanel
    context={context}
    sendAlert={actions.addAlert}
    readContact={actions.fetchCrmObjectProperties}
  />
));

interface SmsPanelProps {
  context: any;
  sendAlert: (alert: { type: 'success' | 'danger' | 'warning' | 'info'; message: string }) => void;
  readContact: (properties: string[]) => Promise<Record<string, string>>;
}

function SmsPanel({ context, sendAlert, readContact }: SmsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [gateway, setGateway] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  // A click on Send right after typing arrives before the new state, so the send reads the text from here
  const form = useRef({ phone: '', message: '' });
  const [sending, setSending] = useState(false);
  const url = API + context.crm.objectId;

  useEffect(() => {
    loadData();
    // Fill in the contact's number; the field stays empty when it cannot be read, or when the user typed first
    readContact(['mobilephone', 'phone'])
      .then((c) => {
        form.current.phone = form.current.phone || c.mobilephone || c.phone || '';
        setPhone(form.current.phone);
      })
      .catch(() => {});
  }, []);

  async function loadData() {
    try {
      const res = await hubspot.fetch(url);
      if (!res.ok) throw new Error(`status ${res.status}`);
      const data = await res.json();
      setGateway(data.gateway);
      setHistory(data.logs);
      setLoadError(false);
    } catch (err) {
      console.error('Failed to load data:', err);
      setLoadError(true);
    }
    setLoading(false);
  }

  async function handleSend() {
    const { phone, message } = form.current;
    if (!phone || !message) {
      sendAlert({ type: 'warning', message: 'Enter the phone number and the message.' });
      return;
    }
    setSending(true);
    // HubSpot repeats a lost request once: the same id sends one SMS
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    try {
      const res = await hubspot.fetch(`${url}/send`, { method: 'POST', timeout: 60000, body: { phone, message, requestId } });
      const data = await res.json();
      if (data.success) {
        sendAlert({
          type: 'success',
          message: gateway.testMode ? 'SMS sent in test mode, it is not delivered' : 'SMS sent'
        });
        form.current.message = '';
        setMessage('');
      } else {
        sendAlert({ type: 'danger', message: data.error || 'Failed to send SMS' });
      }
    } catch (err) {
      // No answer does not mean not sent
      sendAlert({ type: 'danger', message: 'The send could not be confirmed. Check the SMS history before sending again.' });
    }
    await loadData();
    setSending(false);
  }

  if (loading) {
    return <LoadingSpinner label="Loading SMS panel..." />;
  }

  if (loadError && !gateway) {
    return (
      <Alert title="Could not load the SMS panel" variant="danger">
        Reload the page. If it stays, open the <Link href={SETTINGS}>kwtSMS settings</Link> and sign in again.
      </Alert>
    );
  }

  return (
    <Flex direction="column" gap="medium">
      {/* Gateway Status Bar */}
      <Flex direction="row" gap="small" align="center">
        <StatusTag variant={gateway?.connected ? 'success' : 'danger'}>
          {gateway?.connected ? 'Connected' : 'Disconnected'}
        </StatusTag>
        {gateway?.testMode && (
          <StatusTag variant="warning">Test Mode</StatusTag>
        )}
        {gateway?.connected && (
          <Text format={{ fontWeight: 'bold' }}>
            Balance: {gateway?.balance ?? 0}
          </Text>
        )}
      </Flex>

      <Divider />

      {/* Send form */}
      {gateway?.connected && gateway?.enabled ? (
        <Flex direction="column" gap="small">
          <Text format={{ fontWeight: 'bold' }}>Send SMS</Text>
          <Input
            label="Phone Number"
            name="phone"
            value={phone}
            onChange={(val: string) => { form.current.phone = val; setPhone(val); }}
            placeholder="965XXXXXXXX"
          />
          <TextArea
            label="Message"
            name="message"
            value={message}
            onChange={(val: string) => { form.current.message = val; setMessage(val); }}
            placeholder="Enter your SMS message..."
          />
          <Text variant="microcopy">
            Sender ID: {gateway?.senderId || 'KWT-SMS'}
          </Text>
          <Button
            variant="primary"
            onClick={handleSend}
            disabled={sending}
          >
            {sending ? 'Sending...' : 'Send SMS'}
          </Button>
        </Flex>
      ) : (
        <Alert title="Gateway not ready" variant="warning">
          {!gateway?.connected
            ? 'Enter your kwtSMS API username and password in the '
            : 'SMS is off. Turn on SMS Enabled in the '}
          <Link href={SETTINGS}>kwtSMS settings</Link>.
        </Alert>
      )}

      <Divider />

      {/* SMS History */}
      <Text format={{ fontWeight: 'bold' }}>SMS History</Text>
      {history.length === 0 ? (
        <EmptyState title="No messages yet" layout="vertical">
          <Text>SMS messages sent to this contact will appear here.</Text>
        </EmptyState>
      ) : (
        <Flex direction="column" gap="extra-small">
          {history.map((log: any) => (
            <Flex
              key={log.id}
              direction="column"
              gap="flush"
            >
                <Text>
                  {log.message?.substring(0, 60)}
                  {log.message?.length > 60 ? '...' : ''}
                </Text>
                <Text variant="microcopy">
                  {new Date(log.createdAt).toLocaleString('en-GB')}
                </Text>
              <StatusTag
                variant={
                  log.status === 'sent'
                    ? 'success'
                    : log.status === 'failed'
                    ? 'danger'
                    : 'default'
                }
              >
                {log.testMode && log.status === 'sent' ? 'sent (test)' : log.status}
              </StatusTag>
            </Flex>
          ))}
        </Flex>
      )}
    </Flex>
  );
}
