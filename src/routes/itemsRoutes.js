const crypto = require('crypto');
const express = require('express');
const storageService = require('../services/storageService');
const translationService = require('../services/translationService');
const privacyService = require('../services/privacyService');
const { uploadSingleImage } = require('../services/uploadService');
const intakeAgent = require('../agents/intakeAgent');
const orchestratorAgent = require('../agents/orchestratorAgent');

const router = express.Router();

function enrichVisibleMatches(sourceItem, rawMatches, allPublicItems) {
  if (sourceItem?.privacyProtected) {
    return [];
  }
  const byId = new Map(allPublicItems.map((item) => [item.id, item]));
  return (rawMatches || [])
    .map((match) => ({
      ...match,
      candidate: byId.get(match.candidateId) || null,
    }))
    .filter((match) => match.candidate !== null && !match.candidate.privacyProtected);
}

router.get('/', async (req, res, next) => {
  try {
    const { type, status, q, lang } = req.query;
    let items = await storageService.getAllPublicItems();

    if (type === 'lost' || type === 'found') {
      items = items.filter((item) => item.type === type);
    }
    if (status === 'open') {
      items = items.filter((item) => item.status !== 'resolved' && item.status !== 'returned');
    } else if (status === 'resolved' || status === 'closed' || status === 'returned') {
      items = items.filter((item) => item.status === 'resolved' || item.status === 'returned');
    }
    if (q && String(q).trim()) {
      const term = String(q).trim().toLowerCase();
      items = items.filter((item) => {
        // Privacy-protected items must only be searchable by public fields
        // (category, broad area, date) to prevent keyword search leaks.
        const fields = item.privacyProtected
          ? [
              item.highValueLabel,
              item.highValueCategory,
              item.broadArea,
              item.eventDate,
              item.aiProfile?.category,
            ]
          : [
              item.description,
              item.descriptionEn,
              item.location,
              item.locationEn,
              item.reporterName,
              item.urgencyCategory,
              item.aiProfile?.itemName,
              item.aiProfile?.category,
              ...(item.aiProfile?.colors || []),
              ...(item.aiProfile?.publicClues || []),
            ];

        const haystack = fields.filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(term);
      });
    }

    const viewerLang = translationService.normalizeLang(lang);
    items = await translationService.localizeItemsForViewer(items, viewerLang);
    res.json({ items, lang: viewerLang });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const item = storageService.toPublicItem(rawItem);
    const viewerLang = translationService.normalizeLang(req.query.lang);
    const allPublicItems = await storageService.getAllPublicItems();

    // Never reveal match details before verification on privacy-protected items.
    const rawMatches = enrichVisibleMatches(rawItem, rawItem.matches, allPublicItems);

    const [[localizedItem], localizedMatches] = await Promise.all([
      translationService.localizeItemsForViewer([item], viewerLang),
      translationService.localizeMatchesForViewer(rawMatches, viewerLang),
    ]);

    res.json({ item: localizedItem, matches: localizedMatches, lang: viewerLang });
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
    const reporterName = privacyService.redactIdNumbers(
      String(req.body.reporterName || 'Anonymous').trim() || 'Anonymous'
    );
    const contactDetails = String(req.body.contactDetails || '').trim();
    const rawPrivateDetails = privacyService.redactIdNumbers(String(req.body.privateDetails || '').trim());
    const sourceLanguage = translationService.normalizeLang(req.body.sourceLanguage);
    const privacyProtectedManual =
      req.body.privacyProtected === 'true' ||
      req.body.privacyProtected === 'on' ||
      req.body.isHighValue === 'true';

    if (type !== 'lost' && type !== 'found') {
      return res.status(400).json({ error: 'Item type must be "lost" or "found".' });
    }
    if (!description || !location || !eventTime) {
      return res.status(400).json({ error: 'Description, location, and time are required.' });
    }

    const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const imageDiskPath = req.file ? req.file.path : null;

    const intake = await intakeAgent.analyzeItem({
      type,
      description,
      location,
      eventTime,
      sourceLanguage,
      privacyProtectedManual,
      imageDiskPath,
      originalFilename: req.file?.originalname || '',
    });

    const reporterToken = crypto.randomBytes(12).toString('hex');

    const created = await storageService.createItem({
      type,
      description: intake.cleanDescription,
      location: intake.cleanLocation,
      sourceLanguage: intake.translation.sourceLanguage,
      descriptionEn: intake.translation.descriptionEn,
      locationEn: intake.translation.locationEn,
      broadArea: intake.broadArea,
      eventDate: intake.eventDate,
      eventTime,
      reporterName,
      contactDetails,
      imageUrl,
      imageDiskPath,
      isUrgent: intake.isUrgent,
      urgencyCategory: intake.urgencyCategory,
      privacyProtected: intake.privacyProtected,
      highValueCategory: intake.highValueCategory,
      sensitiveImageDetected: intake.sensitiveMedia.detected,
      sensitiveImageTypes: intake.sensitiveMedia.types,
      sensitiveImageWarning: intake.sensitiveMedia.warning,
      // Private details are only stored for found items and never translated or serialized.
      privateDetails: type === 'found' ? rawPrivateDetails : '',
      reporterToken,
      aiProfile: intake.aiProfile,
      matches: [],
    });

    const workflowResult = await orchestratorAgent.handleNewReport(created);
    const allPublicItems = await storageService.getAllPublicItems();
    const visibleMatches = enrichVisibleMatches(created, workflowResult.matches, allPublicItems);
    const localizedMatches = await translationService.localizeMatchesForViewer(
      visibleMatches,
      sourceLanguage
    );

    res.status(201).json({
      item: storageService.toPublicItem(workflowResult.item),
      matches: localizedMatches,
      matchCount: workflowResult.matches.length,
      notification: workflowResult.notification,
      reporterToken,
      accessToken: reporterToken,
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

    const viewerLang = translationService.normalizeLang(req.query.lang || req.body?.lang);
    const workflowResult = await orchestratorAgent.handleInvestigate(rawItem);
    const allPublicItems = await storageService.getAllPublicItems();
    const visibleMatches = enrichVisibleMatches(rawItem, workflowResult.matches, allPublicItems);
    const localizedMatches = await translationService.localizeMatchesForViewer(
      visibleMatches,
      viewerLang
    );

    res.json({
      item: storageService.toPublicItem(workflowResult.item),
      matches: localizedMatches,
      matchCount: workflowResult.matches.length,
      matchesHiddenUntilVerified: Boolean(rawItem.privacyProtected),
      aiAnalyzed: workflowResult.aiAnalyzed,
      note: workflowResult.note,
      notification: workflowResult.notification,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/return', async (req, res, next) => {
  try {
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const providedToken = String(req.body?.reporterToken || '');
    const claims = await storageService.getRawClaimsByItemId(rawItem.id);
    const hasVerifiedClaim = claims.some((c) => c.verdict === 'verified');

    if (rawItem.reporterToken && providedToken !== rawItem.reporterToken && !hasVerifiedClaim) {
      return res.status(403).json({
        error: 'Only the original reporter or a verified claimant session can mark this item as returned.',
      });
    }

    const result = await orchestratorAgent.markAsReturned(rawItem, {
      returnNote: req.body?.returnNote || '',
    });
    res.json(result);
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
    if (!['open', 'resolved', 'returned'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Status must be "open", "resolved", or "returned".' });
    }

    const providedToken = String(req.body.reporterToken || '');
    if (rawItem.reporterToken && providedToken !== rawItem.reporterToken) {
      return res.status(403).json({
        error: 'Only the original reporter browser session can change this case status.',
      });
    }

    const updated = await storageService.updateItem(rawItem.id, { status: nextStatus });
    if (nextStatus === 'resolved' || nextStatus === 'returned') {
      await storageService.purgeProofFilesForItem(rawItem.id);
    }
    res.json({ item: storageService.toPublicItem(updated) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
