const crypto = require('crypto');
const express = require('express');
const storageService = require('../services/storageService');
const { uploadSingleImage } = require('../services/uploadService');
const intakeAgent = require('../agents/intakeAgent');
const matchAgent = require('../agents/matchAgent');

const router = express.Router();

function enrichMatches(rawMatches, allPublicItems) {
  const byId = new Map(allPublicItems.map((item) => [item.id, item]));
  return (rawMatches || [])
    .map((match) => ({
      ...match,
      candidate: byId.get(match.candidateId) || null,
    }))
    .filter((match) => match.candidate !== null);
}

router.get('/', async (req, res, next) => {
  try {
    const { type, status, q } = req.query;
    let items = await storageService.getAllPublicItems();

    if (type === 'lost' || type === 'found') {
      items = items.filter((item) => item.type === type);
    }
    if (status === 'open' || status === 'resolved') {
      items = items.filter((item) => item.status === status);
    }
    if (q && String(q).trim()) {
      const term = String(q).trim().toLowerCase();
      items = items.filter((item) => {
        const haystack = [
          item.description,
          item.location,
          item.reporterName,
          item.aiProfile?.itemName,
          item.aiProfile?.category,
          ...(item.aiProfile?.colors || []),
          ...(item.aiProfile?.publicClues || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(term);
      });
    }

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const item = await storageService.getPublicItemById(req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    const allPublicItems = await storageService.getAllPublicItems();
    const matches = enrichMatches(item.matches, allPublicItems);
    res.json({ item, matches });
  } catch (err) {
    next(err);
  }
});

router.post('/', uploadSingleImage, async (req, res, next) => {
  try {
    const type = String(req.body.type || '').trim().toLowerCase();
    const description = String(req.body.description || '').trim();
    const location = String(req.body.location || '').trim();
    const eventTime = String(req.body.eventTime || '').trim();
    const reporterName = String(req.body.reporterName || 'Anonymous').trim() || 'Anonymous';
    const rawPrivateDetails = String(req.body.privateDetails || '').trim();

    if (type !== 'lost' && type !== 'found') {
      return res.status(400).json({ error: 'Item type must be "lost" or "found".' });
    }
    if (!description || !location || !eventTime) {
      return res.status(400).json({ error: 'Description, location, and time are required.' });
    }

    const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const imageDiskPath = req.file ? req.file.path : null;

    const aiProfile = await intakeAgent.analyzeItem({
      type,
      description,
      location,
      eventTime,
      imageDiskPath,
    });

    const reporterToken = crypto.randomBytes(12).toString('hex');

    const created = await storageService.createItem({
      type,
      description,
      location,
      eventTime,
      reporterName,
      imageUrl,
      imageDiskPath,
      // Private details are only stored for found items and never serialized to clients.
      privateDetails: type === 'found' ? rawPrivateDetails : '',
      reporterToken,
      aiProfile,
      matches: [],
    });

    const allPublicItems = await storageService.getAllPublicItems();
    const matchResult = await matchAgent.findMatches(created, allPublicItems);

    const updated = await storageService.updateItem(created.id, {
      matches: matchResult.matches,
    });

    res.status(201).json({
      item: storageService.toPublicItem(updated),
      matches: enrichMatches(matchResult.matches, allPublicItems),
      reporterToken,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/investigate', async (req, res, next) => {
  try {
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const allPublicItems = await storageService.getAllPublicItems();
    const matchResult = await matchAgent.findMatches(rawItem, allPublicItems);

    const updated = await storageService.updateItem(rawItem.id, {
      matches: matchResult.matches,
    });

    res.json({
      item: storageService.toPublicItem(updated),
      matches: enrichMatches(matchResult.matches, allPublicItems),
      aiAnalyzed: matchResult.aiAnalyzed,
      note: matchResult.note || null,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', async (req, res, next) => {
  try {
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const nextStatus = String(req.body.status || '').trim();
    if (nextStatus !== 'open' && nextStatus !== 'resolved') {
      return res.status(400).json({ error: 'Status must be "open" or "resolved".' });
    }

    const providedToken = String(req.body.reporterToken || '');
    if (rawItem.reporterToken && providedToken !== rawItem.reporterToken) {
      return res.status(403).json({
        error: 'Only the original reporter browser session can change this case status.',
      });
    }

    const updated = await storageService.updateItem(rawItem.id, { status: nextStatus });
    res.json({ item: storageService.toPublicItem(updated) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
