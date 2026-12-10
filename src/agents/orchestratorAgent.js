const crypto = require('crypto');
const storageService = require('../services/storageService');
const privacyService = require('../services/privacyService');
const matchAgent = require('./matchAgent');
const verifyAgent = require('./verifyAgent');
const notifierAgent = require('./notifierAgent');

const SAFETY_TIP = 'Safety tip: Meet in a public place or campus security desk, and never pay money to get an item back.';

const DESK_LABELS = {
  police_station: 'Police Station',
  campus_security: 'Campus Security Desk',
};

async function log(agent, action, details, itemId = null, status = 'info') {
  return storageService.addActivity({
    agent,
    action: privacyService.redactIdNumbers(action),
    details: privacyService.redactIdNumbers(details),
    itemId,
    status,
  });
}

function getSafeLabel(item) {
  if (item.privacyProtected) {
    return `Protected ${privacyService.getCategoryLabel(item.highValueCategory)} (${item.broadArea || 'General area'})`;
  }
  return item.aiProfile?.itemName || item.id;
}

async function runMatcherAndNotify(rawItem, triggerLabel) {
  const safeLabel = getSafeLabel(rawItem);
  await log(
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

  await log(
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
    await log(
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

async function handleNewReport(rawItem) {
  const safeLabel = getSafeLabel(rawItem);
  const langTag = rawItem.sourceLanguage && rawItem.sourceLanguage !== 'en'
    ? ` (translated ${rawItem.sourceLanguage} -> en for matching)`
    : '';

  await log(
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
    await log(
      'Notifier',
      'Flagged urgent item alert',
      `Marked "${safeLabel}" as urgent (${rawItem.urgencyCategory}).`,
      rawItem.id,
      'warning'
    );
  }

  if (rawItem.sensitiveImageDetected && !rawItem.privacyProtected) {
    await notifierAgent.notifySensitiveImage({ sourceItem: rawItem });
    await log(
      'Notifier',
      'Hid sensitive photo preview',
      `Detected ${(rawItem.sensitiveImageTypes || []).join(', ')} in uploaded image and hid public preview.`,
      rawItem.id,
      'warning'
    );
  }

  return runMatcherAndNotify(rawItem, 'new report');
}

async function handleInvestigate(rawItem) {
  return runMatcherAndNotify(rawItem, 'manual investigation');
}

async function startVerification(rawItem, claimantName, claimantContact = '') {
  const stats = await storageService.getAttemptStatsForItem(rawItem.id);
  if (stats.locked) {
    const err = new Error('Maximum 3 verification attempts reached for this item. Please visit a Police Station or Campus Security Desk in person.');
    err.status = 429;
    throw err;
  }

  await log(
    'Orchestrator',
    `Starting verification attempt ${stats.attemptsUsed + 1}/${stats.maxAttempts}`,
    `Invoking Verifier to generate 3 challenge questions for ${claimantName}.`,
    rawItem.id,
    'info'
  );

  const { questions, aiAnalyzed } = await verifyAgent.generateQuestions(rawItem);
  const claimAccessToken = crypto.randomBytes(12).toString('hex');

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

  await log(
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

async function submitVerificationAnswers(rawItem, rawClaim, answers, { proofFileDiskPath = null, proofFileUrl = null, proofNote = '' } = {}) {
  const cleanAnswers = answers.map((a) => privacyService.redactIdNumbers(a));
  const cleanProofNote = privacyService.redactIdNumbers(proofNote);

  await log(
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

  await log(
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
    await storageService.updateItem(rawItem.id, {
      status: 'pending_in_person',
    });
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

  await log(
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

async function completeInPersonVerification(rawItem, rawClaim, { deskType, officerName = 'Duty Officer', ownershipProofChecked, idVerified, deskNotes = '' }) {
  if (!DESK_LABELS[deskType]) {
    const err = new Error('Desk type must be "police_station" or "campus_security".');
    err.status = 400;
    throw err;
  }
  if (ownershipProofChecked !== true || idVerified !== true) {
    const err = new Error('Both ownership proof and government ID must be checked in person.');
    err.status = 400;
    throw err;
  }
  if (rawClaim.verdict !== 'pending_in_person' && rawClaim.inPersonStatus !== 'pending_desk_check') {
    const err = new Error('This claim is not awaiting in-person verification.');
    err.status = 409;
    throw err;
  }

  const deskLabel = DESK_LABELS[deskType];
  const cleanNotes = privacyService.redactIdNumbers(deskNotes);
  const cleanOfficer = privacyService.redactIdNumbers(officerName) || 'Duty Officer';

  const { notification, handoverCode } = await notifierAgent.notifyInPersonVerified({
    foundItem: rawItem,
    claim: rawClaim,
    deskLabel,
  });

  const updatedClaim = await storageService.updateClaim(rawClaim.id, {
    verdict: 'verified',
    inPersonStatus: 'verified',
    inPersonVerified: true,
    inPersonDesk: deskType,
    inPersonDeskLabel: deskLabel,
    inPersonOfficer: cleanOfficer,
    inPersonNotes: cleanNotes,
    inPersonVerifiedAt: new Date().toISOString(),
    handoverCode,
    handoverCodeUsed: false,
  });

  const updatedItem = await storageService.updateItem(rawItem.id, {
    status: 'in_person_verified',
  });

  await log(
    'Orchestrator',
    `Completed in-person verification at ${deskLabel}`,
    `Checked ownership proof and ID (without storing ID numbers); cleared for one-time code handover.`,
    rawItem.id,
    'success'
  );

  await log(
    'Notifier',
    `Issued one-time handover code ${handoverCode}`,
    notification.message,
    rawItem.id,
    'success'
  );

  return {
    item: storageService.toPublicItem(updatedItem),
    claim: storageService.toPublicClaim(updatedClaim),
    handoverCode,
    notification,
  };
}

async function redeemHandoverCode(rawItem, code) {
  if (rawItem.status === 'returned') {
    const err = new Error('This case is already marked as returned and closed.');
    err.status = 409;
    throw err;
  }
  const normalizedCode = String(code || '').trim().toUpperCase();
  const claims = await storageService.getRawClaimsByItemId(rawItem.id);
  const matchingClaim = claims.find(
    (c) => c.handoverCode && c.handoverCode.toUpperCase() === normalizedCode
  );

  if (!matchingClaim) {
    const err = new Error('Invalid handover code for this item.');
    err.status = 400;
    throw err;
  }

  if (rawItem.privacyProtected && !matchingClaim.inPersonVerified) {
    const err = new Error('In-person verification at a Police Station or Campus Security Desk is required before handover.');
    err.status = 403;
    throw err;
  }

  if (matchingClaim.handoverCodeUsed) {
    const err = new Error('This one-time handover code has already been redeemed.');
    err.status = 409;
    throw err;
  }

  await storageService.updateClaim(matchingClaim.id, {
    handoverCodeUsed: true,
    redeemedAt: new Date().toISOString(),
  });

  const updatedItem = await storageService.updateItem(rawItem.id, {
    status: 'resolved',
  });

  const purgedCount = await storageService.purgeProofFilesForItem(rawItem.id);
  await storageService.markHandoverCodeUsedInNotifications(rawItem.id, matchingClaim.handoverCode);

  const notification = await notifierAgent.notifyHandoverRedeemed({
    foundItem: rawItem,
    claimantName: matchingClaim.claimantName,
    handoverCode: matchingClaim.handoverCode,
  });

  await log(
    'Notifier',
    `Redeemed one-time handover code ${matchingClaim.handoverCode}`,
    `Confirmed handover to ${matchingClaim.claimantName}; case closed${purgedCount ? ` and deleted ${purgedCount} proof file(s)` : ''}.`,
    rawItem.id,
    'success'
  );

  return {
    item: storageService.toPublicItem(updatedItem),
    notification,
    purgedProofCount: purgedCount,
  };
}

async function markAsReturned(rawItem, { returnNote = '' } = {}) {
  if (rawItem.status === 'returned') {
    const err = new Error('This case is already marked as returned and closed.');
    err.status = 409;
    throw err;
  }

  const cleanNote = privacyService.redactIdNumbers(returnNote);
  const updatedItem = await storageService.updateItem(rawItem.id, {
    status: 'returned',
    returnedAt: new Date().toISOString(),
    returnNote: cleanNote,
  });

  const purgedCount = await storageService.purgeProofFilesForItem(rawItem.id);

  await log(
    'Orchestrator',
    'Marked item as returned & closed case',
    `Closed case "${getSafeLabel(rawItem)}".${purgedCount ? ` Deleted ${purgedCount} uploaded proof file(s).` : ''}`,
    rawItem.id,
    'success'
  );

  const notification = await notifierAgent.notifyCaseReturned({
    item: updatedItem,
    returnNote: cleanNote,
  });

  await log(
    'Notifier',
    'Sent return confirmation notification',
    notification.message,
    rawItem.id,
    'success'
  );

  return {
    item: storageService.toPublicItem(updatedItem),
    notification,
    purgedProofCount: purgedCount,
  };
}

function resolveParticipantRole(rawItem, rawClaim, accessToken) {
  const token = String(accessToken || '').trim();
  if (!token) return null;
  if (rawItem.reporterToken && token === rawItem.reporterToken) return 'finder';
  if (rawClaim.claimAccessToken && token === rawClaim.claimAccessToken) return 'owner';
  return null;
}

function assertContactEligible(rawItem, rawClaim) {
  if (rawItem.privacyProtected) {
    if (!rawClaim.inPersonVerified || rawClaim.verdict !== 'verified') {
      const err = new Error(
        'For high-value items, contact exchange unlocks only after the desk confirms in-person verification.'
      );
      err.status = 403;
      throw err;
    }
    return;
  }
  if (rawClaim.verdict !== 'verified') {
    const err = new Error('Claimant must pass verification before sharing contact details.');
    err.status = 403;
    throw err;
  }
}

async function agreeToShareContact(rawItem, rawClaim, { accessToken, contactDetails = '' }) {
  const role = resolveParticipantRole(rawItem, rawClaim, accessToken);
  if (!role) {
    const err = new Error('Valid secret access token for this finder or owner is required.');
    err.status = 403;
    throw err;
  }

  assertContactEligible(rawItem, rawClaim);

  const cleanContact = String(contactDetails || '').trim();
  let latestItem = rawItem;
  if (role === 'finder' && cleanContact) {
    latestItem = await storageService.updateItem(rawItem.id, { contactDetails: cleanContact });
  }

  const patch = role === 'finder'
    ? { finderConsent: true }
    : {
        ownerConsent: true,
        ...(cleanContact ? { claimantContact: cleanContact } : {}),
      };

  const updatedClaim = await storageService.updateClaim(rawClaim.id, patch);

  await log(
    'Orchestrator',
    `${role === 'finder' ? 'Finder' : 'Owner'} agreed to share contact`,
    'Recorded explicit contact-sharing consent (contact details kept private until mutual agreement).',
    rawItem.id,
    'info'
  );

  const unlocked = Boolean(updatedClaim.finderConsent && updatedClaim.ownerConsent);
  let notification = null;
  if (unlocked) {
    notification = await notifierAgent.notifyContactUnlocked({
      foundItem: latestItem,
      claim: updatedClaim,
    });
    await log(
      'Notifier',
      'Unlocked mutual contact exchange',
      'Both finder and owner consented; secure contact channel is now open for their access tokens only.',
      rawItem.id,
      'success'
    );
  }

  return {
    role,
    unlocked,
    finderConsent: Boolean(updatedClaim.finderConsent),
    ownerConsent: Boolean(updatedClaim.ownerConsent),
    safetyTip: SAFETY_TIP,
    claim: storageService.toPublicClaim(updatedClaim),
    notification,
  };
}

async function getUnlockedContacts(rawItem, rawClaim, { accessToken }) {
  const role = resolveParticipantRole(rawItem, rawClaim, accessToken);
  if (!role) {
    const err = new Error('Forbidden: secret access token does not match this report or claim.');
    err.status = 403;
    throw err;
  }

  assertContactEligible(rawItem, rawClaim);

  const unlocked = Boolean(rawClaim.finderConsent && rawClaim.ownerConsent);
  if (!unlocked) {
    return {
      unlocked: false,
      role,
      finderConsent: Boolean(rawClaim.finderConsent),
      ownerConsent: Boolean(rawClaim.ownerConsent),
      safetyTip: SAFETY_TIP,
      contacts: null,
    };
  }

  return {
    unlocked: true,
    role,
    finderConsent: true,
    ownerConsent: true,
    safetyTip: SAFETY_TIP,
    contacts: {
      finderName: rawItem.reporterName || 'Finder',
      finderContact: rawItem.contactDetails || 'No contact provided',
      ownerName: rawClaim.claimantName || 'Owner',
      ownerContact: rawClaim.claimantContact || 'No contact provided',
    },
  };
}

module.exports = {
  SAFETY_TIP,
  handleNewReport,
  handleInvestigate,
  startVerification,
  submitVerificationAnswers,
  completeInPersonVerification,
  agreeToShareContact,
  getUnlockedContacts,
  redeemHandoverCode,
  markAsReturned,
};
