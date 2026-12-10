const geminiService = require('../services/geminiService');

const SYSTEM_PROMPT = `You are the Ownership Verification Agent for "Lost & Found Detective".
A claimant is trying to prove they own a FOUND item.
You will be given:
1. The finder's confidential private details (marks, contents, hidden identifiers).
2. The public item description and optional photo.
3. The claimant's ownership proof statement.

CRITICAL SECURITY RULE:
- NEVER reveal, quote, hint at, or expose ANY of the finder's private details in your feedback!
- Your feedback must ONLY say whether the claimant's statement aligns or conflicts with the confidential record, or what general aspect could not be confirmed, without leaking what the true secret details are.

Return valid JSON with this exact shape:
{
  "verdict": "verified | partial | mismatch",
  "confidence": 0,
  "feedback": "1-2 sentences of non-leaking detective assessment"
}`;

async function verifyOwnership(foundItem, proofStatement) {
  const privateDetails = (foundItem.privateDetails || '').trim();

  if (!privateDetails) {
    return {
      verdict: 'pending_review',
      confidence: 0,
      feedback: 'The finder did not register private verification marks or contents. Please coordinate directly using public case details.',
      aiAnalyzed: false,
    };
  }

  if (!geminiService.isConfigured()) {
    return {
      verdict: 'pending_review',
      confidence: 0,
      feedback: 'Your ownership proof was recorded securely, but AI verification requires GEMINI_API_KEY in .env.',
      aiAnalyzed: false,
    };
  }

  const userPrompt = [
    `Found Item Public Description: ${foundItem.description}`,
    `Found Location: ${foundItem.location}`,
    `Found Time: ${foundItem.eventTime}`,
    `CONFIDENTIAL FINDER PRIVATE DETAILS (DO NOT LEAK): ${privateDetails}`,
    `CLAIMANT PROOF STATEMENT: ${proofStatement}`,
  ].join('\n');

  try {
    const result = await geminiService.generateJson({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt,
      imagePath: foundItem.imageDiskPath || null,
    });

    const allowedVerdicts = new Set(['verified', 'partial', 'mismatch']);
    const verdict = allowedVerdicts.has(result.verdict) ? result.verdict : 'partial';

    return {
      verdict,
      confidence: Math.max(0, Math.min(100, Number(result.confidence) || 0)),
      feedback: String(result.feedback || 'Assessment completed.'),
      aiAnalyzed: true,
    };
  } catch (error) {
    return {
      verdict: 'pending_review',
      confidence: 0,
      feedback: `Verification recorded for manual review (${error.message}).`,
      aiAnalyzed: false,
    };
  }
}

module.exports = {
  verifyOwnership,
};
