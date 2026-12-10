const express = require('express');
const storageService = require('../services/storageService');
const verifyAgent = require('../agents/verifyAgent');

const router = express.Router();

router.get('/:id/claims', async (req, res, next) => {
  try {
    const item = await storageService.getPublicItemById(req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    const claims = await storageService.getClaimsByItemId(item.id);
    res.json({ claims });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/claims', async (req, res, next) => {
  try {
    const rawItem = await storageService.getRawItemById(req.params.id);
    if (!rawItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (rawItem.type !== 'found') {
      return res.status(400).json({ error: 'Ownership verification applies only to found items.' });
    }

    const claimantName = String(req.body.claimantName || '').trim() || 'Anonymous Claimant';
    const proofStatement = String(req.body.proofStatement || '').trim();

    if (!proofStatement) {
      return res.status(400).json({ error: 'Please provide secret marks, contents, or identifying proof.' });
    }

    const evaluation = await verifyAgent.verifyOwnership(rawItem, proofStatement);

    const claim = await storageService.createClaim({
      itemId: rawItem.id,
      claimantName,
      proofStatement,
      verdict: evaluation.verdict,
      confidence: evaluation.confidence,
      feedback: evaluation.feedback,
      aiAnalyzed: evaluation.aiAnalyzed,
    });

    res.status(201).json({ claim });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
