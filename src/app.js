'use strict';

const express = require('express');
const { webhookHandler } = require('./webhook');

const app = express();

// Capture the raw request body so webhook signature verification works.
app.use(
  express.json({
    verify(req, _res, buf) {
      req.rawBody = buf.toString('utf8');
    },
  })
);

app.post('/webhook', webhookHandler);

// Simple health-check endpoint.
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

module.exports = app;
