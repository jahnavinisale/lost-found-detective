const express = require('express');
const multer = require('multer');
const config = require('./src/config');
const healthRoutes = require('./src/routes/healthRoutes');
const itemsRoutes = require('./src/routes/itemsRoutes');
const claimsRoutes = require('./src/routes/claimsRoutes');
const activityRoutes = require('./src/routes/activityRoutes');

const app = express();

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.use(express.static(config.publicDir));
app.use('/uploads', express.static(config.uploadsDir));

app.use('/api/health', healthRoutes);
app.use('/api/items', itemsRoutes);
app.use('/api/items', claimsRoutes);
app.use('/api', activityRoutes);

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }
  if (err && err.message) {
    const status = err.status || 400;
    return res.status(status).json({ error: err.message });
  }
  return res.status(500).json({ error: 'Internal server error.' });
});

if (require.main === module) {
  app.listen(config.port, () => {
    console.log(`Lost & Found Detective listening on http://localhost:${config.port}`);
  });
}

module.exports = app;
