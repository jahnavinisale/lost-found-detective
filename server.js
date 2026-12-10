const path = require('path');
const express = require('express');
const multer = require('multer');
const config = require('./src/config');
const storageService = require('./src/services/storageService');
const { securityHeaders, createRateLimiter } = require('./src/middleware/securityMiddleware');
const healthRoutes = require('./src/routes/healthRoutes');
const itemsRoutes = require('./src/routes/itemsRoutes');
const claimsRoutes = require('./src/routes/claimsRoutes');
const activityRoutes = require('./src/routes/activityRoutes');

function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);

  const apiLimiter = createRateLimiter({
    windowMs: options.rateWindowMs || 60 * 1000,
    max: options.apiRateLimitMax || 240,
    message: 'Too many API requests. Please slow down and try again shortly.',
  });

  const writeLimiter = createRateLimiter({
    windowMs: options.rateWindowMs || 60 * 1000,
    max: options.writeRateLimitMax || 60,
    message: 'Too many submissions or verification attempts. Please wait a minute and try again.',
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.use(express.static(config.publicDir));
  app.get('/', (_req, res) => {
    res.sendFile(path.join(config.publicDir, 'index.html'));
  });

  // Protect uploads: never serve proof files publicly, and never serve hidden high-value/sensitive images.
  app.use('/uploads', async (req, res, next) => {
    try {
      const requested = decodeURIComponent(req.path || '').replace(/^\/+/, '');
      if (!requested || path.basename(requested) !== requested || requested.includes('..')) {
        return res.status(400).json({ error: 'Invalid upload file path.' });
      }
      if (requested.startsWith('proof-')) {
        return res.status(403).json({ error: 'Ownership proof files are private.' });
      }
      const rawItems = await storageService.getAllRawItems();
      const matchedItem = rawItems.find((item) => item.imageUrl === `/uploads/${requested}`);
      if (matchedItem && (matchedItem.privacyProtected || matchedItem.sensitiveImageDetected)) {
        return res.status(403).json({ error: 'This image is hidden for privacy protection.' });
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      return next();
    } catch (err) {
      return next(err);
    }
  }, express.static(config.uploadsDir));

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
      const status = err.status || 400;
      return res.status(status).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

const app = createApp();
app.createApp = createApp;

if (require.main === module && !config.isVercel) {
  app.listen(config.port, () => {
    console.log(`Lost & Found Detective listening on http://localhost:${config.port}`);
  });
}

module.exports = app;
