'use strict';

const nodemailer = require('nodemailer');

/**
 * Create a nodemailer transporter from environment configuration.
 * Supports any SMTP-compatible provider (Gmail, SendGrid, Mailgun, etc.)
 */
function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

/**
 * Build a human-readable email body from the AI Agent summary payload.
 *
 * @param {object} callObject  The `payload.object` from the Zoom webhook event.
 * @returns {{ subject: string, text: string, html: string }}
 */
function buildEmailContent(callObject) {
  const callerName = callObject.caller?.name || 'Unknown';
  const callerNumber = callObject.caller?.phone_number || 'N/A';
  const calleeNumber = callObject.callee?.phone_number || 'N/A';
  const startTime = callObject.start_time || 'N/A';
  const endTime = callObject.end_time || 'N/A';
  const duration = callObject.duration != null ? `${callObject.duration}s` : 'N/A';
  const summary = callObject.summary || 'No summary available.';
  const actionItems = Array.isArray(callObject.action_items)
    ? callObject.action_items
    : [];

  const subject = `Zoom Phone AI Agent Call Summary – ${callerName} (${startTime})`;

  const actionItemsText =
    actionItems.length > 0
      ? `Action Items:\n${actionItems.map((item) => `  - ${item}`).join('\n')}`
      : 'Action Items: None';

  const actionItemsHtml =
    actionItems.length > 0
      ? `<h3>Action Items</h3><ul>${actionItems.map((item) => `<li>${item}</li>`).join('')}</ul>`
      : '<h3>Action Items</h3><p>None</p>';

  const text = [
    'Zoom Phone AI Agent – Call Summary',
    '===================================',
    `Caller:    ${callerName} (${callerNumber})`,
    `Callee:    ${calleeNumber}`,
    `Start:     ${startTime}`,
    `End:       ${endTime}`,
    `Duration:  ${duration}`,
    '',
    'Summary:',
    summary,
    '',
    actionItemsText,
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <h2>Zoom Phone AI Agent – Call Summary</h2>
  <table style="border-collapse:collapse;width:100%;">
    <tr><td style="padding:4px 8px;font-weight:bold;">Caller</td><td style="padding:4px 8px;">${callerName} (${callerNumber})</td></tr>
    <tr><td style="padding:4px 8px;font-weight:bold;">Callee</td><td style="padding:4px 8px;">${calleeNumber}</td></tr>
    <tr><td style="padding:4px 8px;font-weight:bold;">Start</td><td style="padding:4px 8px;">${startTime}</td></tr>
    <tr><td style="padding:4px 8px;font-weight:bold;">End</td><td style="padding:4px 8px;">${endTime}</td></tr>
    <tr><td style="padding:4px 8px;font-weight:bold;">Duration</td><td style="padding:4px 8px;">${duration}</td></tr>
  </table>
  <h3>Summary</h3>
  <p>${summary.replace(/\n/g, '<br />')}</p>
  ${actionItemsHtml}
</body>
</html>
`.trim();

  return { subject, text, html };
}

/**
 * Send an email containing the AI Agent call summary.
 *
 * @param {object} callObject  The `payload.object` from the Zoom webhook event.
 * @returns {Promise<object>} nodemailer send result.
 */
async function sendSummaryEmail(callObject) {
  const transporter = createTransporter();
  const { subject, text, html } = buildEmailContent(callObject);

  return transporter.sendMail({
    from: process.env.EMAIL_FROM,
    to: process.env.EMAIL_TO,
    subject,
    text,
    html,
  });
}

module.exports = { sendSummaryEmail, buildEmailContent, createTransporter };
