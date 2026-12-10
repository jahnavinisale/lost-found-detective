const express = require('express');
const storageService = require('../services/storageService');
const privacyService = require('../services/privacyService');
const { uploadProofFile } = require('../services/uploadService');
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
    return body.answers.map((a) => String(a || '').trim());
  }
  if (typeof body?.answers === 'string') {
    try {
      const parsed = JSON.parse(body.answers);
      if (Array.isArray(parsed)) {
        return parsed.map((a) => String(a || '').trim());
      }
    } catch {
      return [];
    }
  }
  return [];
}

router.get('/:id/claims', async (req, res, next) => {
  try {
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
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (rawItem.type !== 'found') {
      return res.status(400).json({ error: 'Ownership verification applies only to found items.' });
    }

    const claimantName = privacyService.redactIdNumbers(
      String(req.body.claimantName || '').trim() || 'Anonymous Claimant'
    );
    const claimantContact = String(req.body.claimantContact || '').trim();
    const result = await orchestratorAgent.startVerification(rawItem, claimantName, claimantContact);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/claims/:claimId/answer', uploadProofFile, async (req, res, next) => {
  try {
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (rawItem.type !== 'found') {
      return res.status(400).json({ error: 'Ownership verification applies only to found items.' });
    }

    const rawClaim = await storageService.getRawClaimById(req.params.claimId);
    if (!rawClaim || rawClaim.itemId !== rawItem.id) {
      return res.status(404).json({ error: 'Verification challenge not found.' });
    }
    if (rawClaim.status === 'completed') {
      return res.status(409).json({ error: 'This verification challenge has already been submitted.' });
    }

    const answers = parseAnswers(req.body);
    if (answers.length !== 3 || answers.some((a) => !a)) {
      return res.status(400).json({ error: 'Please answer all 3 verification questions.' });
    }

    const proofNote = String(req.body?.proofNote || '').trim();
    const proofFileDiskPath = req.file ? req.file.path : null;
    const proofFileUrl = req.file ? `/uploads/${req.file.filename}` : null;

    if (rawItem.privacyProtected && !proofFileDiskPath && !proofNote) {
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
    next(err);
  }
});

router.post('/:id/claims/:claimId/in-person-verify', async (req, res, next) => {
  try {
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const rawClaim = await storageService.getRawClaimById(req.params.claimId);
    if (!rawClaim || rawClaim.itemId !== rawItem.id) {
      return res.status(404).json({ error: 'Verification claim not found.' });
    }

    // Explicitly do NOT accept or store government ID numbers.
    const deskType = String(req.body?.deskType || '').trim();
    const officerName = String(req.body?.officerName || '').trim();
    const ownershipProofChecked = req.body?.ownershipProofChecked === true;
    const idVerified = req.body?.idVerified === true;
    const deskNotes = String(req.body?.deskNotes || '').trim();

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
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    const rawClaim = await storageService.getRawClaimById(req.params.claimId);
    if (!rawClaim || rawClaim.itemId !== rawItem.id) {
      return res.status(404).json({ error: 'Verification claim not found.' });
    }

    const accessToken = extractAccessToken(req);
    const contactDetails = String(req.body?.contactDetails || '').trim();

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
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const handoverCode = String(req.body.handoverCode || '').trim();
    if (!handoverCode) {
      return res.status(400).json({ error: 'Please enter the one-time handover code.' });
    }

    const result = await orchestratorAgent.redeemHandoverCode(rawItem, handoverCode);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
