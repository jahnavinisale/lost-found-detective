const express = require('express');
const config = require('../config');
const geminiService = require('../services/geminiService');
const storageService = require('../services/storageService');

const router = express.Router();

router.get('/', async (_req, res, next) => {
  try {
    const items = await storageService.getAllPublicItems();
    const counts = {
      total: items.length,
      lost: items.filter((i) => i.type === 'lost' && i.status === 'open').length,
      found: items.filter((i) => i.type === 'found' && i.status === 'open').length,
      resolved: items.filter((i) => i.status === 'resolved').length,
    };

    res.json({
      status: 'ok',
      geminiConfigured: geminiService.isConfigured(),
      geminiModel: config.geminiModel,
      counts,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
