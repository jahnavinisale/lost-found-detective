const express = require('express');
const storageService = require('../services/storageService');
const privacyService = require('../services/privacyService');
const { uploadProofFile, cleanupUploadedFile } = require('../services/uploadService');
const { stripControlChars, validateTextField } = require('../middleware/securityMiddleware');
const { createHttpError, asyncRoute } = require('../utils/httpError');
const { loadItemOrThrow, loadItemAndClaimOrThrow } = require('../utils/routeHelpers');
const orchestratorAgent = require('../agents/orchestratorAgent');

const router = express.Router();

const REQUIRED_ANSWER_COUNT = 3;
const MAX_ANSWER_LENGTH = 500;
const BEARER_PREFIX = 'bearer ';

function extractAccessToken(req) {
  const headerToken = req.get('x-access-token');
  if (headerToken) return headerToken.trim();
  const auth = req.get('authorization');
  if (auth && auth.toLowerCase().startsWith(BEARER_PREFIX)) {
    return auth.slice(BEARER_PREFIX.length).trim();
  }
  if (req.body?.accessToken) return String(req.body.accessToken).trim();
  if (req.query?.accessToken) return String(req.query.accessToken).trim();
  return '';
}

function parseAnswers(body) {
  if (Array.isArray(body?.answers)) {
    return body.answers.map((a) => stripControlChars(a).slice(0, MAX_ANSWER_LENGTH));
  }
  if (typeof body?.answers === 'string') {
    try {
      const parsed = JSON.parse(body.answers);
      if (Array.isArray(parsed)) {
        return parsed.map((a) => stripControlChars(a).slice(0, MAX_ANSWER_LENGTH));
      }
    } catch {
      return [];
    }
  }
  return [];
}

function assertItemClaimable(rawItem) {
  if (rawItem.type !== 'found') {
    throw createHttpError(400, 'Ownership verification applies only to found items.');
  }
  if (rawItem.status === 'resolved' || rawItem.status === 'returned') {
    throw createHttpError(409, 'This case is already closed.');
  }
}

router.get(
  '/:id/claims',
  asyncRoute(async (req, res) => {
    const rawItem = await loadItemOrThrow(req.params.id);
    const [claims, attemptStats] = await Promise.all([
      storageService.getClaimsByItemId(rawItem.id),
      storageService.getAttemptStatsForItem(rawItem.id),
    ]);
    res.json({ claims, attemptStats });
  })
);

router.post(
  '/:id/claims/start',
  asyncRoute(async (req, res) => {
    const rawItem = await loadItemOrThrow(req.params.id);
    assertItemClaimable(rawItem);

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
  })
);

router.post(
  '/:id/claims/:claimId/answer',
  uploadProofFile,
  asyncRoute(async (req, res) => {
    try {
      const { rawItem, rawClaim } = await loadItemAndClaimOrThrow(req.params.id, req.params.claimId);
      assertItemClaimable(rawItem);

      if (rawClaim.status === 'completed') {
        throw createHttpError(409, 'This verification challenge has already been submitted.');
      }

      const answers = parseAnswers(req.body);
      if (answers.length !== REQUIRED_ANSWER_COUNT || answers.some((a) => !a)) {
        throw createHttpError(400, 'Please answer all 3 verification questions.');
      }

      const proofNote = validateTextField(req.body?.proofNote || '', {
        label: 'Proof note',
        maxLength: 1000,
      });
      const proofFileDiskPath = req.file ? req.file.path : null;
      const proofFileUrl = req.file ? `/uploads/${req.file.filename}` : null;

      if (rawItem.privacyProtected && !proofFileDiskPath && !proofNote) {
        throw createHttpError(
          400,
          'High-value privacy mode requires ownership proof (upload a bill/old photo or describe your proof).'
        );
      }

      const result = await orchestratorAgent.submitVerificationAnswers(rawItem, rawClaim, answers, {
        proofFileDiskPath,
        proofFileUrl,
        proofNote,
      });
      res.json(result);
    } catch (err) {
      await cleanupUploadedFile(req.file);
      throw err;
    }
  })
);

router.post(
  '/:id/claims/:claimId/in-person-verify',
  asyncRoute(async (req, res) => {
    const { rawItem, rawClaim } = await loadItemAndClaimOrThrow(req.params.id, req.params.claimId);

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
  })
);

router.post(
  '/:id/claims/:claimId/contact-consent',
  asyncRoute(async (req, res) => {
    const { rawItem, rawClaim } = await loadItemAndClaimOrThrow(req.params.id, req.params.claimId);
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
  })
);

router.get(
  '/:id/claims/:claimId/contact',
  asyncRoute(async (req, res) => {
    const { rawItem, rawClaim } = await loadItemAndClaimOrThrow(req.params.id, req.params.claimId);
    const accessToken = extractAccessToken(req);
    const result = await orchestratorAgent.getUnlockedContacts(rawItem, rawClaim, {
      accessToken,
    });
    res.json(result);
  })
);

router.post(
  '/:id/handover/redeem',
  asyncRoute(async (req, res) => {
    const rawItem = await loadItemOrThrow(req.params.id);
    const handoverCode = validateTextField(req.body.handoverCode || '', {
      label: 'Handover code',
      required: true,
      maxLength: 24,
    });

    const result = await orchestratorAgent.redeemHandoverCode(rawItem, handoverCode);
    res.json(result);
  })
);

module.exports = router;
