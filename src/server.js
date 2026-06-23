'use strict';

require('dotenv').config();

const app = require('./app');

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Zoom webhook server listening on port ${PORT}`);
});
