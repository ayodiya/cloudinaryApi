require('dotenv').config({ quiet: true });

const path = require('path');
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const cloudinary = require('./config/cloudinary');

const uploadRoutes = require('./routes/upload');

const app = express();
const port = Number(process.env.PORT || 3000);
const jsonLimit = process.env.JSON_BODY_LIMIT || '25mb';

const corsOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors(corsOrigins.length > 0 ? { origin: corsOrigins } : undefined));
app.use(express.json({ limit: jsonLimit }));
app.use(express.urlencoded({ extended: true, limit: jsonLimit }));

// Tolerate clients that send a JSON body with a `text/plain` content type,
// which is what `fetch(url, { method: 'POST', body: JSON.stringify(...) })`
// does when no Content-Type header is set.
app.use(express.text({ type: 'text/plain', limit: jsonLimit }));
app.use((req, res, next) => {
  if (typeof req.body === 'string') {
    const trimmed = req.body.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        req.body = JSON.parse(trimmed);
      } catch {
        // Leave the raw string in place; the route will explain what is missing.
      }
    }
  }
  next();
});

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'cloudinary-upload-api',
    configured: cloudinary.isConfigured(),
    folder: process.env.CLOUDINARY_FOLDER || null,
    maxFileSizeMB: Number(process.env.MAX_FILE_SIZE_MB || 20),
    maxFiles: Number(process.env.MAX_FILES || 10),
    time: new Date().toISOString(),
  });
});

// On serverless platforms the module is imported before env vars are used.
// Initialize lazily and return a clear error instead of crashing the process.
app.use(
  '/api',
  (req, res, next) => {
    try {
      cloudinary.initCloudinary();
      return next();
    } catch (error) {
      return res.status(500).json({ success: false, error: error.message });
    }
  },
  uploadRoutes
);

// Small browser test page: http://localhost:3000
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Not found.' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  let status = err.status || err.statusCode;
  let message = err.message;

  if (err instanceof multer.MulterError) {
    status = 413;
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = `File is too large. Max ${Number(
        process.env.MAX_FILE_SIZE_MB || 20
      )} MB per file.`;
    } else if (err.code === 'LIMIT_FILE_COUNT') {
      message = `Too many files. Max ${Number(
        process.env.MAX_FILES || 10
      )} files per request.`;
    } else if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      status = 400;
      message = `Unexpected file field: ${err.field}`;
    }
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body is too large.';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Request body is not valid JSON. Send a valid JSON body with Content-Type: application/json.';
  } else if (err.http_code) {
    // Cloudinary API error
    status = 502;
    message = `Cloudinary error: ${err.message}`;
  }

  if (!status || status < 400) status = 500;
  if (status >= 500) console.error('[error]', err);

  res.status(status).json({
    success: false,
    error: message || 'Unexpected error.',
  });
});

if (require.main === module) {
  try {
    cloudinary.initCloudinary();
  } catch (error) {
    console.error(`\n[config] ${error.message}\n`);
    process.exit(1);
  }

  app.listen(port, () => {
    console.log(`Cloudinary Upload API listening on http://localhost:${port}`);
    console.log(`Test page: http://localhost:${port}`);
    console.log(`Upload endpoint: POST http://localhost:${port}/api/upload`);
  });
}

module.exports = app;
