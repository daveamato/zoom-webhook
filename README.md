# zoom-webhook

A Node.js webhook server that listens for **Zoom Phone AI Companion call-summary** events and emails the summary to a configured recipient.

## How it works

1. Zoom sends a `phone.ai_companion_call_summary` webhook event after each AI-assisted phone call.
2. The server verifies the request signature using HMAC-SHA256.
3. The call summary (caller, callee, duration, summary text, action items) is formatted into a plain-text and HTML email.
4. The email is sent via any SMTP-compatible provider (Gmail, SendGrid, Mailgun, etc.).

## Prerequisites

- Node.js 18+
- An SMTP server or transactional email provider
- A [Zoom Marketplace app](https://marketplace.zoom.us/) with a webhook event subscription for `phone.ai_companion_call_summary`

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and fill in all required values:

| Variable | Description |
|---|---|
| `ZOOM_WEBHOOK_SECRET_TOKEN` | Secret token from your Zoom app's Event Subscription settings |
| `SMTP_HOST` | SMTP server hostname |
| `SMTP_PORT` | SMTP port (587 for STARTTLS, 465 for SSL) |
| `SMTP_SECURE` | `true` for port 465, `false` for STARTTLS |
| `SMTP_USER` | SMTP username / login |
| `SMTP_PASS` | SMTP password |
| `EMAIL_FROM` | Sender address |
| `EMAIL_TO` | Recipient address for summary emails |
| `PORT` | HTTP port the server listens on (default: `3000`) |

### 3. Start the server

```bash
npm start
```

## Zoom App Configuration

1. Go to [Zoom Marketplace](https://marketplace.zoom.us/) and create or edit your app.
2. Under **Feature → Event Subscriptions**, add a new subscription.
3. Set the **Event notification endpoint URL** to `https://<your-domain>/webhook`.
4. Add the event type **Phone → AI Companion Call Summary** (`phone.ai_companion_call_summary`).
5. Save – Zoom will send a URL-validation challenge that the server handles automatically.

## Webhook endpoint

| Method | Path | Description |
|---|---|---|
| `POST` | `/webhook` | Receives Zoom webhook events |
| `GET` | `/health` | Health check |

## Running tests

```bash
npm test
```

## Security

- Every inbound request is verified against Zoom's HMAC-SHA256 signature before processing.
- Requests with a timestamp older than 10 minutes are rejected to prevent replay attacks.
- Never commit your `.env` file – it is listed in `.gitignore`.
