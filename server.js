const path = require('path');
const express = require('express');
const multer = require('multer');
const config = require('./src/config');
const storageService = require('./src/services/storageService');
const { securityHeaders, createRateLimiter } = require('./src/middleware/securityMiddleware');
const { createHttpError } = require('./src/utils/httpError');
const healthRoutes = require('./src/routes/healthRoutes');
const itemsRoutes = require('./src/routes/itemsRoutes');
const claimsRoutes = require('./src/routes/claimsRoutes');
const activityRoutes = require('./src/routes/activityRoutes');

const JSON_BODY_LIMIT = '1mb';
const DEFAULT_RATE_WINDOW_MS = 60 * 1000;
const DEFAULT_API_RATE_LIMIT = 240;
const DEFAULT_WRITE_RATE_LIMIT = 60;

/**
 * Protects `/uploads` by blocking `proof-*` files and hidden high-value/sensitive images.
 */
async function uploadPrivacyGuard(req, res, next) {
  try {
    const requested = decodeURIComponent(req.path || '').replace(/^\/+/, '');
    if (!requested || path.basename(requested) !== requested || requested.includes('..')) {
      return next(createHttpError(400, 'Invalid upload file path.'));
    }
    if (requested.startsWith('proof-')) {
      return next(createHttpError(403, 'Ownership proof files are private.'));
    }
    const rawItems = await storageService.getAllRawItems();
    const matchedItem = rawItems.find((item) => item.imageUrl === `/uploads/${requested}`);
    if (matchedItem && (matchedItem.privacyProtected || matchedItem.sensitiveImageDetected)) {
      return next(createHttpError(403, 'This image is hidden for privacy protection.'));
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Builds and configures the Express application instance.
 * @param {{ rateWindowMs?: number, apiRateLimitMax?: number, writeRateLimitMax?: number }} [options]
 * @returns {import('express').Express}
 */
function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);

  const windowMs = options.rateWindowMs || DEFAULT_RATE_WINDOW_MS;
  const apiLimiter = createRateLimiter({
    windowMs,
    max: options.apiRateLimitMax || DEFAULT_API_RATE_LIMIT,
    message: 'Too many API requests. Please slow down and try again shortly.',
  });

  const writeLimiter = createRateLimiter({
    windowMs,
    max: options.writeRateLimitMax || DEFAULT_WRITE_RATE_LIMIT,
    message: 'Too many submissions or verification attempts. Please wait a minute and try again.',
  });

  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: JSON_BODY_LIMIT }));

  app.use(express.static(config.publicDir));
  app.get('/', (_req, res) => {
    res.sendFile(path.join(config.publicDir, 'index.html'));
  });

  app.use('/uploads', uploadPrivacyGuard, express.static(config.uploadsDir));

  app.use('/api', apiLimiter);
  app.use('/api/items', (req, res, next) => {
    if (req.method === 'POST' && req.path !== '/my-cases') {
      return writeLimiter(req, res, next);
    }
    return next();
  });

  app.use('/api/health', healthRoutes);
  app.use('/api/items', itemsRoutes);
  app.use('/api/items', claimsRoutes);
  app.use('/api', activityRoutes);

  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Uploaded file exceeds the 5 MB limit.' });
      }
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    }
    if (err && err.message) {
      return res.status(err.status || 400).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

const app = createApp();
app.createApp = createApp;

if (require.main === module && !config.isVercel) {
  app.listen(config.port);
}

module.exports = app;
