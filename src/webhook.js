'use strict';

const crypto = require('crypto');
const { sendSummaryEmail } = require('./email');

/**
 * The Zoom webhook event emitted when Zoom Phone AI Companion generates
 * a post-call summary.
 */
const AI_SUMMARY_EVENT = 'phone.ai_companion_call_summary';

/**
 * Verify the Zoom webhook request signature.
 *
 * Zoom signs every webhook delivery with an HMAC-SHA256 signature derived
 * from the raw request body and includes it in the `x-zm-signature` header
 * together with a timestamp in `x-zm-request-timestamp`.
 *
 * @param {import('express').Request} req
 * @returns {boolean}
 */
function verifySignature(req) {
  const secret = process.env.ZOOM_WEBHOOK_SECRET_TOKEN;
  if (!secret) {
    return false;
  }

  const timestamp = req.headers['x-zm-request-timestamp'];
  const signature = req.headers['x-zm-signature'];

  if (!timestamp || !signature) {
    return false;
  }

  // Reject requests older than 10 minutes to prevent replay attacks.
  const now = Date.now();
  if (Math.abs(now - Number(timestamp) * 1000) > 10 * 60 * 1000) {
    return false;
  }

  const rawBody = req.rawBody;
  const message = `v0:${timestamp}:${rawBody}`;
  const expected = `v0=${crypto.createHmac('sha256', secret).update(message).digest('hex')}`;

  // timingSafeEqual requires equal-length buffers; pad if lengths differ so
  // we always take the constant-time path and return false on mismatch.
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * Handle Zoom webhook URL-validation challenge.
 * Zoom sends this once when a webhook endpoint is first registered.
 *
 * @param {object} payload  Parsed request body.
 * @param {import('express').Response} res
 */
function handleUrlValidation(payload, res) {
  const plainToken = payload.payload?.plainToken;
  if (!plainToken) {
    return res.status(400).json({ error: 'Missing plainToken' });
  }

  const secret = process.env.ZOOM_WEBHOOK_SECRET_TOKEN;
  const encryptedToken = crypto
    .createHmac('sha256', secret)
    .update(plainToken)
    .digest('hex');

  return res.json({ plainToken, encryptedToken });
}

/**
 * Express route handler for the Zoom webhook endpoint.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
async function webhookHandler(req, res) {
  // Verify Zoom's HMAC signature before processing any events.
  if (!verifySignature(req)) {
    return res.status(401).json({ error: 'Invalid signature' });
  }

  const body = req.body;
  const event = body.event;

  // Handle the URL-validation challenge that Zoom sends during endpoint setup.
  if (event === 'endpoint.url_validation') {
    return handleUrlValidation(body, res);
  }

  // Process the AI Agent call summary event.
  if (event === AI_SUMMARY_EVENT) {
    const callObject = body.payload?.object;
    if (!callObject) {
      return res.status(400).json({ error: 'Missing payload.object' });
    }

    try {
      await sendSummaryEmail(callObject);
      return res.json({ status: 'email sent' });
    } catch (err) {
      console.error('Failed to send summary email:', err);
      return res.status(500).json({ error: 'Failed to send email' });
    }
  }

  // Acknowledge all other events with 200 so Zoom does not retry them.
  return res.json({ status: 'ignored' });
}

module.exports = { webhookHandler, verifySignature, handleUrlValidation, AI_SUMMARY_EVENT };
