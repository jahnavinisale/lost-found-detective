const crypto = require('crypto');
const storageService = require('../services/storageService');
const privacyService = require('../services/privacyService');
const { createHttpError } = require('../utils/httpError');
const matchAgent = require('./matchAgent');
const verifyAgent = require('./verifyAgent');
const notifierAgent = require('./notifierAgent');
const { logAgentAction, getSafeLabel } = require('./agentLogger');
const handoverCoordinator = require('./handoverCoordinator');

const CLAIM_TOKEN_BYTES = 12;

async function runMatcherAndNotify(rawItem, triggerLabel) {
  const safeLabel = getSafeLabel(rawItem);
  await logAgentAction(
    'Orchestrator',
    `Dispatching Matcher (${triggerLabel})`,
    `Comparing ${rawItem.type} report "${safeLabel}" against opposite-type reports.`,
    rawItem.id,
    'info'
  );

  const allRawItems = await storageService.getAllRawItems();
  const matchResult = await matchAgent.findMatches(rawItem, allRawItems);

  const updated = await storageService.updateItem(rawItem.id, {
    matches: matchResult.matches,
  });

  const topScore = matchResult.matches[0]?.score ?? 0;
  const anyProtected = Boolean(
    rawItem.privacyProtected ||
    matchResult.matches.some((m) => allRawItems.find((i) => i.id === m.candidateId)?.privacyProtected)
  );

  await logAgentAction(
    'Matcher',
    `Checked ${matchResult.candidatesChecked} opposite-type report(s)`,
    matchResult.matches.length
      ? anyProtected
        ? `Found ${matchResult.matches.length} protected lead(s); details held until verification.`
        : `Found ${matchResult.matches.length} match(es); top score ${topScore}/100.`
      : 'No matches scored 25 or above.',
    rawItem.id,
    matchResult.matches.length ? 'success' : 'info'
  );

  let notification = null;
  if (matchResult.matches.length > 0) {
    notification = await notifierAgent.notifyMatches({
      sourceItem: updated,
      matches: matchResult.matches,
      allItems: allRawItems,
    });
    await logAgentAction(
      'Notifier',
      'Created match notification',
      anyProtected
        ? 'Sent privacy-protected match alert without exposing match details.'
        : `Sent in-app alert for top match (${topScore}/100).`,
      rawItem.id,
      'success'
    );
  }

  return {
    item: updated,
    matches: matchResult.matches,
    aiAnalyzed: matchResult.aiAnalyzed,
    note: matchResult.note || null,
    notification,
  };
}

/**
 * Logs intake metadata, triggers priority/privacy notifications, and dispatches matching.
 * @param {object} rawItem
 * @returns {Promise<object>}
 */
async function handleNewReport(rawItem) {
  const safeLabel = getSafeLabel(rawItem);
  const langTag = rawItem.sourceLanguage && rawItem.sourceLanguage !== 'en'
    ? ` (translated ${rawItem.sourceLanguage} -> en for matching)`
    : '';

  await logAgentAction(
    'Intake',
    `Profiled new ${rawItem.type} report${rawItem.privacyProtected ? ' [PRIVACY-PROTECTED]' : ''}${rawItem.isUrgent ? ' [URGENT]' : ''}`,
    rawItem.privacyProtected
      ? `Protected public view (${safeLabel}, ${rawItem.eventDate}).`
      : `Extracted public profile "${safeLabel}" at ${rawItem.locationEn || rawItem.location}${langTag}.`,
    rawItem.id,
    rawItem.privacyProtected || rawItem.isUrgent ? 'warning' : 'success'
  );

  if (rawItem.isUrgent) {
    await notifierAgent.notifyUrgentReport({ sourceItem: rawItem });
    await logAgentAction(
      'Notifier',
      'Flagged urgent item alert',
      `Marked "${safeLabel}" as urgent (${rawItem.urgencyCategory}).`,
      rawItem.id,
      'warning'
    );
  }

  if (rawItem.sensitiveImageDetected && !rawItem.privacyProtected) {
    await notifierAgent.notifySensitiveImage({ sourceItem: rawItem });
    await logAgentAction(
      'Notifier',
      'Hid sensitive photo preview',
      `Detected ${(rawItem.sensitiveImageTypes || []).join(', ')} in uploaded image and hid public preview.`,
      rawItem.id,
      'warning'
    );
  }

  return runMatcherAndNotify(rawItem, 'new report');
}

/**
 * Re-runs the Matcher agent on an existing report.
 * @param {object} rawItem
 * @returns {Promise<object>}
 */
async function handleInvestigate(rawItem) {
  return runMatcherAndNotify(rawItem, 'manual investigation');
}

/**
 * Starts a 3-question ownership verification challenge while enforcing the 3-attempt limit.
 * @param {object} rawItem
 * @param {string} claimantName
 * @param {string} [claimantContact]
 * @returns {Promise<object>}
 */
async function startVerification(rawItem, claimantName, claimantContact = '') {
  const stats = await storageService.getAttemptStatsForItem(rawItem.id);
  if (stats.locked) {
    throw createHttpError(
      429,
      'Maximum 3 verification attempts reached for this item. Please visit a Police Station or Campus Security Desk in person.'
    );
  }

  await logAgentAction(
    'Orchestrator',
    `Starting verification attempt ${stats.attemptsUsed + 1}/${stats.maxAttempts}`,
    `Invoking Verifier to generate 3 challenge questions for ${claimantName}.`,
    rawItem.id,
    'info'
  );

  const { questions, aiAnalyzed } = await verifyAgent.generateQuestions(rawItem);
  const claimAccessToken = crypto.randomBytes(CLAIM_TOKEN_BYTES).toString('hex');

  const claim = await storageService.createClaim({
    itemId: rawItem.id,
    claimantName,
    claimantContact: String(claimantContact || '').trim(),
    claimAccessToken,
    finderConsent: false,
    ownerConsent: false,
    attemptNumber: stats.attemptsUsed + 1,
    status: 'awaiting_answers',
    questions,
    answers: [],
    score: null,
    verdict: 'awaiting_answers',
    inPersonStatus: null,
    inPersonVerified: false,
    inPersonDesk: null,
    questionScores: [],
    feedback: rawItem.privacyProtected
      ? 'Answer all 3 hidden-detail questions and provide ownership proof (bill or old photo).'
      : 'Answer all 3 verification questions to complete ownership check.',
    handoverCode: null,
    handoverCodeUsed: false,
    aiAnalyzed,
  });

  await logAgentAction(
    'Verifier',
    'Issued 3 verification questions',
    `Generated 3 non-leaking questions for ${claimantName} (${aiAnalyzed ? 'Gemini AI' : 'fallback'}).`,
    rawItem.id,
    'info'
  );

  const updatedStats = await storageService.getAttemptStatsForItem(rawItem.id);
  return {
    claim: storageService.toPublicClaim(claim),
    attemptStats: updatedStats,
    claimAccessToken,
  };
}

/**
 * Scores claimant verification answers, persists proof metadata, and dispatches outcome alerts.
 * @param {object} rawItem
 * @param {object} rawClaim
 * @param {string[]} answers
 * @param {{ proofFileDiskPath?: string|null, proofFileUrl?: string|null, proofNote?: string }} [proofOptions]
 * @returns {Promise<object>}
 */
async function submitVerificationAnswers(
  rawItem,
  rawClaim,
  answers,
  { proofFileDiskPath = null, proofFileUrl = null, proofNote = '' } = {}
) {
  const cleanAnswers = answers.map((a) => privacyService.redactIdNumbers(a));
  const cleanProofNote = privacyService.redactIdNumbers(proofNote);

  await logAgentAction(
    'Orchestrator',
    `Evaluating verification answers (Attempt ${rawClaim.attemptNumber || 1}/${storageService.MAX_VERIFICATION_ATTEMPTS})`,
    `Passing 3 answers${proofFileDiskPath || cleanProofNote ? ' + ownership proof' : ''} from ${rawClaim.claimantName} to Verifier.`,
    rawItem.id,
    'info'
  );

  const evaluation = await verifyAgent.scoreAnswers(rawItem, rawClaim.questions, cleanAnswers, {
    proofFileDiskPath,
    proofNote: cleanProofNote,
  });

  const isProtectedPass = Boolean(rawItem.privacyProtected && evaluation.verdict === 'verified');
  const storedVerdict = isProtectedPass ? 'pending_in_person' : evaluation.verdict;

  await logAgentAction(
    'Verifier',
    `Scored answers: ${evaluation.score}/100 (${storedVerdict})`,
    evaluation.feedback,
    rawItem.id,
    evaluation.verdict === 'verified' ? 'success' : 'warning'
  );

  const { notification, handoverCode } = await notifierAgent.notifyVerification({
    foundItem: rawItem,
    claim: rawClaim,
    verdict: evaluation.verdict,
    score: evaluation.score,
  });

  if (isProtectedPass) {
    await storageService.updateItem(rawItem.id, { status: 'pending_in_person' });
  }

  const updatedClaim = await storageService.updateClaim(rawClaim.id, {
    status: 'completed',
    answers: cleanAnswers,
    proofFileDiskPath,
    proofFileUrl,
    proofNote: cleanProofNote,
    proofSubmitted: Boolean(proofFileDiskPath || cleanProofNote),
    score: evaluation.score,
    verdict: storedVerdict,
    inPersonStatus: isProtectedPass ? 'pending_desk_check' : null,
    inPersonVerified: false,
    questionScores: evaluation.questionScores,
    feedback: isProtectedPass
      ? `${evaluation.feedback} Status is now Pending in-person verification at a Police Station or Campus Security Desk.`
      : evaluation.feedback,
    handoverCode,
    handoverCodeUsed: false,
    aiAnalyzed: evaluation.aiAnalyzed,
    verifiedAt: new Date().toISOString(),
  });

  await logAgentAction(
    'Notifier',
    isProtectedPass
      ? 'Set status to Pending in-person verification'
      : handoverCode
        ? `Created one-time handover code ${handoverCode}`
        : 'Sent verification outcome notification',
    notification.message,
    rawItem.id,
    isProtectedPass || handoverCode ? 'success' : 'info'
  );

  const attemptStats = await storageService.getAttemptStatsForItem(rawItem.id);
  return {
    claim: storageService.toPublicClaim(updatedClaim),
    handoverCode,
    notification,
    attemptStats,
  };
}

module.exports = {
  SAFETY_TIP: handoverCoordinator.SAFETY_TIP,
  handleNewReport,
  handleInvestigate,
  startVerification,
  submitVerificationAnswers,
  completeInPersonVerification: handoverCoordinator.completeInPersonVerification,
  agreeToShareContact: handoverCoordinator.agreeToShareContact,
  getUnlockedContacts: handoverCoordinator.getUnlockedContacts,
  redeemHandoverCode: handoverCoordinator.redeemHandoverCode,
  markAsReturned: handoverCoordinator.markAsReturned,
};
