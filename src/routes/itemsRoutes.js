const crypto = require('crypto');
const express = require('express');
const storageService = require('../services/storageService');
const translationService = require('../services/translationService');
const privacyService = require('../services/privacyService');
const { uploadSingleImage, cleanupUploadedFile } = require('../services/uploadService');
const { isValidEntityId, stripControlChars, validateTextField } = require('../middleware/securityMiddleware');
const { createHttpError, asyncRoute } = require('../utils/httpError');
const { loadItemOrThrow } = require('../utils/routeHelpers');
const intakeAgent = require('../agents/intakeAgent');
const orchestratorAgent = require('../agents/orchestratorAgent');

const router = express.Router();

const MAX_SEARCH_TERM_LENGTH = 200;
const MAX_MY_CASES_TOKENS = 100;
const MAX_TOKEN_LENGTH = 128;
const REPORTER_TOKEN_BYTES = 12;
const VALID_ITEM_STATUSES = new Set(['open', 'resolved', 'returned']);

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

function timingSafeTokenMatch(expected, provided) {
  if (!expected || !provided) return false;
  const a = Buffer.from(String(expected), 'utf8');
  const b = Buffer.from(String(provided), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function resolveMyCaseStatus(rawItem, itemClaims = []) {
  if (rawItem.status === 'resolved' || rawItem.status === 'returned') {
    return 'recovered';
  }
  if (
    rawItem.status === 'pending_in_person' ||
    rawItem.status === 'in_person_verified' ||
    itemClaims.length > 0
  ) {
    return 'verification';
  }
  if (Array.isArray(rawItem.matches) && rawItem.matches.length > 0) {
    return 'matched';
  }
  return 'open';
}

function itemMatchesQuery(item, term) {
  // Privacy-protected items are searchable strictly by public fields to prevent keyword leaks.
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

  return fields.filter(Boolean).join(' ').toLowerCase().includes(term);
}

router.get(
  '/',
  asyncRoute(async (req, res) => {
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
      const term = stripControlChars(q).slice(0, MAX_SEARCH_TERM_LENGTH).toLowerCase();
      items = items.filter((item) => itemMatchesQuery(item, term));
    }

    const viewerLang = translationService.normalizeLang(lang);
    items = await translationService.localizeItemsForViewer(items, viewerLang);
    res.json({ items, lang: viewerLang });
  })
);

router.post(
  '/my-cases',
  asyncRoute(async (req, res) => {
    const rawTokens = req.body?.tokens;
    const viewerLang = translationService.normalizeLang(req.body?.lang);
    res.setHeader('Cache-Control', 'no-store');

    if (!rawTokens || typeof rawTokens !== 'object' || Array.isArray(rawTokens)) {
      return res.json({ items: [], lang: viewerLang });
    }

    const validTokenMap = new Map();
    for (const [id, token] of Object.entries(rawTokens).slice(0, MAX_MY_CASES_TOKENS)) {
      const cleanToken = stripControlChars(token);
      if (isValidEntityId(id) && cleanToken && cleanToken.length <= MAX_TOKEN_LENGTH) {
        validTokenMap.set(id, cleanToken);
      }
    }

    if (validTokenMap.size === 0) {
      return res.json({ items: [], lang: viewerLang });
    }

    const allRawItems = await storageService.getAllRawItems();
    const matchedEntries = [];

    for (const rawItem of allRawItems) {
      const providedToken = validTokenMap.get(rawItem.id);
      if (!providedToken || !timingSafeTokenMatch(rawItem.reporterToken, providedToken)) {
        continue;
      }
      const claims = rawItem.type === 'found'
        ? await storageService.getRawClaimsByItemId(rawItem.id)
        : [];
      matchedEntries.push({
        publicItem: storageService.toPublicItem(rawItem),
        myStatus: resolveMyCaseStatus(rawItem, claims),
      });
    }

    matchedEntries.sort(
      (a, b) => new Date(b.publicItem.createdAt) - new Date(a.publicItem.createdAt)
    );

    const localized = await translationService.localizeItemsForViewer(
      matchedEntries.map((e) => e.publicItem),
      viewerLang
    );

    const items = localized.map((item, idx) => ({
      ...item,
      myStatus: matchedEntries[idx].myStatus,
    }));

    return res.json({ items, lang: viewerLang });
  })
);

router.get(
  '/:id',
  asyncRoute(async (req, res) => {
    const rawItem = await loadItemOrThrow(req.params.id);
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
  })
);

router.post(
  '/',
  uploadSingleImage,
  asyncRoute(async (req, res) => {
    try {
      const type = stripControlChars(req.body.type || '').toLowerCase();
      if (type !== 'lost' && type !== 'found') {
        throw createHttpError(400, 'Item type must be "lost" or "found".');
      }

      const description = validateTextField(req.body.description, {
        label: 'Description',
        required: true,
        minLength: 2,
        maxLength: 2000,
      });
      const location = validateTextField(req.body.location, {
        label: 'Location',
        required: true,
        minLength: 2,
        maxLength: 300,
      });
      const eventTime = validateTextField(req.body.eventTime, {
        label: 'Date & time',
        required: true,
        maxLength: 64,
      });
      if (Number.isNaN(Date.parse(eventTime))) {
        throw createHttpError(400, 'Please provide a valid date and time.');
      }

      const rawReporter = validateTextField(req.body.reporterName || 'Anonymous', {
        label: 'Reporter name',
        maxLength: 100,
      }) || 'Anonymous';
      const reporterName = privacyService.redactIdNumbers(rawReporter);
      const contactDetails = validateTextField(req.body.contactDetails || '', {
        label: 'Contact details',
        maxLength: 200,
      });
      const rawPrivateInput = validateTextField(req.body.privateDetails || '', {
        label: 'Private details',
        maxLength: 1500,
      });
      const rawPrivateDetails = privacyService.redactIdNumbers(rawPrivateInput);
      const sourceLanguage = translationService.normalizeLang(req.body.sourceLanguage);
      const privacyProtectedManual =
        req.body.privacyProtected === 'true' ||
        req.body.privacyProtected === 'on' ||
        req.body.isHighValue === 'true';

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

      const reporterToken = crypto.randomBytes(REPORTER_TOKEN_BYTES).toString('hex');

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
      await cleanupUploadedFile(req.file);
      throw err;
    }
  })
);

router.post(
  '/:id/investigate',
  asyncRoute(async (req, res) => {
    const rawItem = await loadItemOrThrow(req.params.id);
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
  })
);

router.post(
  '/:id/return',
  asyncRoute(async (req, res) => {
    const rawItem = await loadItemOrThrow(req.params.id);
    const returnNote = validateTextField(req.body?.returnNote || '', {
      label: 'Return note',
      maxLength: 500,
    });
    const providedToken = stripControlChars(req.body?.reporterToken || '');
    const claims = await storageService.getRawClaimsByItemId(rawItem.id);
    const hasVerifiedClaim = claims.some((c) => c.verdict === 'verified');

    if (rawItem.reporterToken && providedToken !== rawItem.reporterToken && !hasVerifiedClaim) {
      throw createHttpError(
        403,
        'Only the original reporter or a verified claimant session can mark this item as returned.'
      );
    }

    const result = await orchestratorAgent.markAsReturned(rawItem, { returnNote });
    res.json(result);
  })
);

router.patch(
  '/:id/status',
  asyncRoute(async (req, res) => {
    const rawItem = await loadItemOrThrow(req.params.id);
    const nextStatus = stripControlChars(req.body.status || '');
    if (!VALID_ITEM_STATUSES.has(nextStatus)) {
      throw createHttpError(400, 'Status must be "open", "resolved", or "returned".');
    }

    const providedToken = stripControlChars(req.body.reporterToken || '');
    if (rawItem.reporterToken && providedToken !== rawItem.reporterToken) {
      throw createHttpError(403, 'Only the original reporter browser session can change this case status.');
    }

    const updated = await storageService.updateItem(rawItem.id, { status: nextStatus });
    if (nextStatus === 'resolved' || nextStatus === 'returned') {
      await storageService.purgeProofFilesForItem(rawItem.id);
    }
    res.json({ item: storageService.toPublicItem(updated) });
  })
);

module.exports = router;
