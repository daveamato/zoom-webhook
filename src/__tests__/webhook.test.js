'use strict';

const crypto = require('crypto');
const request = require('supertest');
const app = require('../app');

const SECRET = 'test-webhook-secret';

/**
 * Build a valid Zoom-style HMAC-SHA256 signature for the given body.
 */
function sign(body, timestamp, secret = SECRET) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  const message = `v0:${timestamp}:${raw}`;
  return `v0=${crypto.createHmac('sha256', secret).update(message).digest('hex')}`;
}

/**
 * Return headers that pass signature verification for a given body string.
 */
function signedHeaders(rawBody, secret = SECRET) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  return {
    'x-zm-request-timestamp': timestamp,
    'x-zm-signature': sign(rawBody, timestamp, secret),
    'content-type': 'application/json',
  };
}

beforeEach(() => {
  process.env.ZOOM_WEBHOOK_SECRET_TOKEN = SECRET;
  process.env.SMTP_HOST = 'smtp.example.com';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_USER = 'user@example.com';
  process.env.SMTP_PASS = 'password';
  process.env.EMAIL_FROM = 'from@example.com';
  process.env.EMAIL_TO = 'to@example.com';
});

// ---------------------------------------------------------------------------
// Health check
// ---------------------------------------------------------------------------

describe('GET /health', () => {
  it('returns 200 with status ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

// ---------------------------------------------------------------------------
// Signature verification
// ---------------------------------------------------------------------------

describe('POST /webhook – signature verification', () => {
  it('returns 401 when no signature headers are present', async () => {
    const res = await request(app)
      .post('/webhook')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ event: 'some.event' }));
    expect(res.status).toBe(401);
  });

  it('returns 401 when signature is wrong', async () => {
    const body = JSON.stringify({ event: 'some.event' });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const res = await request(app)
      .post('/webhook')
      .set('content-type', 'application/json')
      .set('x-zm-request-timestamp', timestamp)
      .set('x-zm-signature', 'v0=invalidsignature')
      .send(body);
    expect(res.status).toBe(401);
  });

  it('returns 401 when timestamp is too old (replay attack)', async () => {
    const body = JSON.stringify({ event: 'some.event' });
    // 15 minutes ago
    const oldTimestamp = (Math.floor(Date.now() / 1000) - 15 * 60).toString();
    const sig = sign(body, oldTimestamp);
    const res = await request(app)
      .post('/webhook')
      .set('content-type', 'application/json')
      .set('x-zm-request-timestamp', oldTimestamp)
      .set('x-zm-signature', sig)
      .send(body);
    expect(res.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// URL validation challenge
// ---------------------------------------------------------------------------

describe('POST /webhook – URL validation', () => {
  it('responds to endpoint.url_validation with encryptedToken', async () => {
    const plainToken = 'some-plain-token';
    const body = {
      event: 'endpoint.url_validation',
      payload: { plainToken },
    };
    const rawBody = JSON.stringify(body);
    const res = await request(app)
      .post('/webhook')
      .set(signedHeaders(rawBody))
      .send(rawBody);

    expect(res.status).toBe(200);
    expect(res.body.plainToken).toBe(plainToken);

    const expectedEncrypted = crypto
      .createHmac('sha256', SECRET)
      .update(plainToken)
      .digest('hex');
    expect(res.body.encryptedToken).toBe(expectedEncrypted);
  });

  it('returns 400 when plainToken is missing from validation payload', async () => {
    const body = { event: 'endpoint.url_validation', payload: {} };
    const rawBody = JSON.stringify(body);
    const res = await request(app)
      .post('/webhook')
      .set(signedHeaders(rawBody))
      .send(rawBody);
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// phone.ai_companion_call_summary event
// ---------------------------------------------------------------------------

describe('POST /webhook – phone.ai_companion_call_summary', () => {
  let mockSendMail;

  beforeEach(() => {
    // Mock nodemailer so tests do not require a real SMTP server.
    mockSendMail = jest.fn().mockResolvedValue({ messageId: 'test-id' });
    jest.mock('nodemailer', () => ({
      createTransport: () => ({ sendMail: mockSendMail }),
    }));
  });

  afterEach(() => {
    jest.resetModules();
    jest.restoreAllMocks();
  });

  it('returns 400 when payload.object is missing', async () => {
    const body = {
      event: 'phone.ai_companion_call_summary',
      payload: {},
    };
    const rawBody = JSON.stringify(body);
    const res = await request(app)
      .post('/webhook')
      .set(signedHeaders(rawBody))
      .send(rawBody);
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// Unrecognised events are acknowledged
// ---------------------------------------------------------------------------

describe('POST /webhook – unrecognised events', () => {
  it('returns 200 with status ignored for unknown event types', async () => {
    const body = { event: 'phone.some_other_event', payload: {} };
    const rawBody = JSON.stringify(body);
    const res = await request(app)
      .post('/webhook')
      .set(signedHeaders(rawBody))
      .send(rawBody);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ignored' });
  });
});

// ---------------------------------------------------------------------------
// Email content builder
// ---------------------------------------------------------------------------

describe('buildEmailContent', () => {
  const { buildEmailContent } = require('../email');

  const fullCallObject = {
    caller: { name: 'Alice', phone_number: '+11234567890' },
    callee: { phone_number: '+10987654321' },
    start_time: '2024-01-01T12:00:00Z',
    end_time: '2024-01-01T12:02:00Z',
    duration: 120,
    summary: 'Customer asked about pricing.',
    action_items: ['Send pricing PDF', 'Schedule follow-up call'],
  };

  it('includes caller name and number in the subject', () => {
    const { subject } = buildEmailContent(fullCallObject);
    expect(subject).toContain('Alice');
    expect(subject).toContain('2024-01-01T12:00:00Z');
  });

  it('includes summary text in the plain-text body', () => {
    const { text } = buildEmailContent(fullCallObject);
    expect(text).toContain('Customer asked about pricing.');
  });

  it('includes action items in the plain-text body', () => {
    const { text } = buildEmailContent(fullCallObject);
    expect(text).toContain('Send pricing PDF');
    expect(text).toContain('Schedule follow-up call');
  });

  it('includes summary text in the HTML body', () => {
    const { html } = buildEmailContent(fullCallObject);
    expect(html).toContain('Customer asked about pricing.');
  });

  it('handles missing optional fields gracefully', () => {
    const minimal = { summary: 'Brief summary.' };
    const { subject, text, html } = buildEmailContent(minimal);
    expect(subject).toBeTruthy();
    expect(text).toContain('Brief summary.');
    expect(html).toContain('Brief summary.');
  });

  it('shows "None" for action items when the array is empty', () => {
    const { text, html } = buildEmailContent({ ...fullCallObject, action_items: [] });
    expect(text).toContain('Action Items: None');
    expect(html).toContain('None');
  });
});
