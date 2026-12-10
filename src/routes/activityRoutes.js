const express = require('express');
const storageService = require('../services/storageService');
const { isValidEntityId } = require('../middleware/securityMiddleware');

const router = express.Router();

router.get('/notifications', async (_req, res, next) => {
  try {
    const notifications = await storageService.getNotifications();
    const unreadCount = notifications.filter((n) => !n.read).length;
    res.json({ notifications, unreadCount });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', async (req, res, next) => {
  try {
    if (!isValidEntityId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid notification ID format.' });
    }
    const updated = await storageService.markNotificationRead(req.params.id);
    if (!updated) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    res.json({ notification: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/read-all', async (_req, res, next) => {
  try {
    const notifications = await storageService.markAllNotificationsRead();
    res.json({ notifications, unreadCount: 0 });
  } catch (err) {
    next(err);
  }
});

router.get('/activity', async (req, res, next) => {
  try {
    const { agent, itemId } = req.query;
    const activities = await storageService.getActivities({ agent, itemId });
    res.json({ activities });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
