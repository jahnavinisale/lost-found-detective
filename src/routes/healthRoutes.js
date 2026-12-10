const express = require('express');
const config = require('../config');
const geminiService = require('../services/geminiService');
const storageService = require('../services/storageService');

const router = express.Router();

router.get('/', async (_req, res, next) => {
  try {
    const [items, notifications] = await Promise.all([
      storageService.getAllPublicItems(),
      storageService.getNotifications(),
    ]);

    const isClosed = (i) => i.status === 'resolved' || i.status === 'returned';
    const counts = {
      total: items.length,
      lost: items.filter((i) => i.type === 'lost' && !isClosed(i)).length,
      found: items.filter((i) => i.type === 'found' && !isClosed(i)).length,
      resolved: items.filter((i) => isClosed(i)).length,
      urgentOpen: items.filter((i) => !isClosed(i) && i.isUrgent).length,
      privacyProtected: items.filter((i) => i.privacyProtected).length,
      unreadNotifications: notifications.filter((n) => !n.read).length,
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
