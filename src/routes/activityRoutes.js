const express = require('express');
const storageService = require('../services/storageService');
const { createHttpError, asyncRoute } = require('../utils/httpError');
const { assertValidIds } = require('../utils/routeHelpers');

const router = express.Router();

router.get(
  '/notifications',
  asyncRoute(async (_req, res) => {
    const notifications = await storageService.getNotifications();
    const unreadCount = notifications.filter((n) => !n.read).length;
    res.json({ notifications, unreadCount });
  })
);

router.patch(
  '/notifications/:id/read',
  asyncRoute(async (req, res) => {
    assertValidIds([[req.params.id, 'notification']]);
    const updated = await storageService.markNotificationRead(req.params.id);
    if (!updated) {
      throw createHttpError(404, 'Notification not found.');
    }
    res.json({ notification: updated });
  })
);

router.post(
  '/notifications/read-all',
  asyncRoute(async (_req, res) => {
    const notifications = await storageService.markAllNotificationsRead();
    res.json({ notifications, unreadCount: 0 });
  })
);

router.get(
  '/activity',
  asyncRoute(async (req, res) => {
    const { agent, itemId } = req.query;
    const activities = await storageService.getActivities({ agent, itemId });
    res.json({ activities });
  })
);

module.exports = router;
