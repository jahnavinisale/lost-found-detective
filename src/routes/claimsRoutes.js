const express = require('express');
const storageService = require('../services/storageService');
const privacyService = require('../services/privacyService');
const { uploadProofFile, cleanupUploadedFile } = require('../services/uploadService');
const { isValidEntityId, stripControlChars, validateTextField } = require('../middleware/securityMiddleware');
const orchestratorAgent = require('../agents/orchestratorAgent');

const router = express.Router();

function extractAccessToken(req) {
  const headerToken = req.get('x-access-token');
  if (headerToken) return headerToken.trim();
  const auth = req.get('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  if (req.body?.accessToken) return String(req.body.accessToken).trim();
  if (req.query?.accessToken) return String(req.query.accessToken).trim();
  return '';
}

function parseAnswers(body) {
  if (Array.isArray(body?.answers)) {
    return body.answers.map((a) => stripControlChars(a).slice(0, 500));
  }
  if (typeof body?.answers === 'string') {
    try {
      const parsed = JSON.parse(body.answers);
      if (Array.isArray(parsed)) {
        return parsed.map((a) => stripControlChars(a).slice(0, 500));
      }
    } catch {
      return [];
    }
  }
  return [];
}

router.get('/:id/claims', async (req, res, next) => {
  try {
    if (!isValidEntityId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid item ID format.' });
    }
    const item = await storageService.getPublicItemById(req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    const [claims, attemptStats] = await Promise.all([
      storageService.getClaimsByItemId(item.id),
      storageService.getAttemptStatsForItem(item.id),
    ]);
    res.json({ claims, attemptStats });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/claims/start', async (req, res, next) => {
  try {
    if (!isValidEntityId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid item ID format.' });
    }
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (rawItem.type !== 'found') {
      return res.status(400).json({ error: 'Ownership verification applies only to found items.' });
    }
    if (rawItem.status === 'resolved' || rawItem.status === 'returned') {
      return res.status(409).json({ error: 'This case is already closed.' });
    }

    const rawClaimantName = validateTextField(req.body.claimantName || 'Anonymous Claimant', {
      label: 'Your name',
      maxLength: 100,
    }) || 'Anonymous Claimant';
    const claimantName = privacyService.redactIdNumbers(rawClaimantName);
    const claimantContact = validateTextField(req.body.claimantContact || '', {
      label: 'Contact details',
      maxLength: 200,
    });
    const result = await orchestratorAgent.startVerification(rawItem, claimantName, claimantContact);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/claims/:claimId/answer', uploadProofFile, async (req, res, next) => {
  try {
    if (!isValidEntityId(req.params.id) || !isValidEntityId(req.params.claimId)) {
      await cleanupUploadedFile(req.file);
      return res.status(400).json({ error: 'Invalid item or claim ID format.' });
    }
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      await cleanupUploadedFile(req.file);
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (rawItem.type !== 'found') {
      await cleanupUploadedFile(req.file);
      return res.status(400).json({ error: 'Ownership verification applies only to found items.' });
    }
    if (rawItem.status === 'resolved' || rawItem.status === 'returned') {
      await cleanupUploadedFile(req.file);
      return res.status(409).json({ error: 'This case is already closed.' });
    }

    const rawClaim = await storageService.getRawClaimById(req.params.claimId);
    if (!rawClaim || rawClaim.itemId !== rawItem.id) {
      await cleanupUploadedFile(req.file);
      return res.status(404).json({ error: 'Verification challenge not found.' });
    }
    if (rawClaim.status === 'completed') {
      await cleanupUploadedFile(req.file);
      return res.status(409).json({ error: 'This verification challenge has already been submitted.' });
    }

    const answers = parseAnswers(req.body);
    if (answers.length !== 3 || answers.some((a) => !a)) {
      await cleanupUploadedFile(req.file);
      return res.status(400).json({ error: 'Please answer all 3 verification questions.' });
    }

    const proofNote = validateTextField(req.body?.proofNote || '', {
      label: 'Proof note',
      maxLength: 1000,
    });
    const proofFileDiskPath = req.file ? req.file.path : null;
    const proofFileUrl = req.file ? `/uploads/${req.file.filename}` : null;

    if (rawItem.privacyProtected && !proofFileDiskPath && !proofNote) {
      await cleanupUploadedFile(req.file);
      return res.status(400).json({
        error: 'High-value privacy mode requires ownership proof (upload a bill/old photo or describe your proof).',
      });
    }

    const result = await orchestratorAgent.submitVerificationAnswers(rawItem, rawClaim, answers, {
      proofFileDiskPath,
      proofFileUrl,
      proofNote,
    });
    res.json(result);
  } catch (err) {
    await cleanupUploadedFile(req.file);
    next(err);
  }
});

router.post('/:id/claims/:claimId/in-person-verify', async (req, res, next) => {
  try {
    if (!isValidEntityId(req.params.id) || !isValidEntityId(req.params.claimId)) {
      return res.status(400).json({ error: 'Invalid item or claim ID format.' });
    }
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const rawClaim = await storageService.getRawClaimById(req.params.claimId);
    if (!rawClaim || rawClaim.itemId !== rawItem.id) {
      return res.status(404).json({ error: 'Verification claim not found.' });
    }

    // Explicitly do NOT accept or store government ID numbers.
    const deskType = stripControlChars(req.body?.deskType || '');
    const officerName = validateTextField(req.body?.officerName || '', {
      label: 'Officer / Guard name',
      required: true,
      maxLength: 100,
    });
    const ownershipProofChecked = req.body?.ownershipProofChecked === true;
    const idVerified = req.body?.idVerified === true;
    const deskNotes = validateTextField(req.body?.deskNotes || '', {
      label: 'Desk notes',
      maxLength: 500,
    });

    const result = await orchestratorAgent.completeInPersonVerification(rawItem, rawClaim, {
      deskType,
      officerName,
      ownershipProofChecked,
      idVerified,
      deskNotes,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/claims/:claimId/contact-consent', async (req, res, next) => {
  try {
    if (!isValidEntityId(req.params.id) || !isValidEntityId(req.params.claimId)) {
      return res.status(400).json({ error: 'Invalid item or claim ID format.' });
    }
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    const rawClaim = await storageService.getRawClaimById(req.params.claimId);
    if (!rawClaim || rawClaim.itemId !== rawItem.id) {
      return res.status(404).json({ error: 'Verification claim not found.' });
    }

    const accessToken = extractAccessToken(req);
    const contactDetails = validateTextField(req.body?.contactDetails || '', {
      label: 'Contact details',
      maxLength: 200,
    });

    const result = await orchestratorAgent.agreeToShareContact(rawItem, rawClaim, {
      accessToken,
      contactDetails,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/:id/claims/:claimId/contact', async (req, res, next) => {
  try {
    if (!isValidEntityId(req.params.id) || !isValidEntityId(req.params.claimId)) {
      return res.status(400).json({ error: 'Invalid item or claim ID format.' });
    }
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    const rawClaim = await storageService.getRawClaimById(req.params.claimId);
    if (!rawClaim || rawClaim.itemId !== rawItem.id) {
      return res.status(404).json({ error: 'Verification claim not found.' });
    }

    const accessToken = extractAccessToken(req);
    const result = await orchestratorAgent.getUnlockedContacts(rawItem, rawClaim, {
      accessToken,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/handover/redeem', async (req, res, next) => {
  try {
    if (!isValidEntityId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid item ID format.' });
    }
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const handoverCode = validateTextField(req.body.handoverCode || '', {
      label: 'Handover code',
      required: true,
      maxLength: 24,
    });

    const result = await orchestratorAgent.redeemHandoverCode(rawItem, handoverCode);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
