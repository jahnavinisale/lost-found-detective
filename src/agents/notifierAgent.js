const crypto = require('crypto');
const storageService = require('../services/storageService');
const privacyService = require('../services/privacyService');

function generateHandoverCode() {
  const token = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `HND-${token}`;
}

function getSafeNotificationTitle(item) {
  if (item.privacyProtected) {
    return `Protected ${privacyService.getCategoryLabel(item.highValueCategory)} (${item.broadArea || 'General area'})`;
  }
  return item.aiProfile?.itemName || item.descriptionEn || item.description.slice(0, 40);
}

/** Creates an urgent priority notification for high-priority items. */
async function notifyUrgentReport({ sourceItem }) {
  if (!sourceItem.isUrgent) return null;
  const itemTitle = getSafeNotificationTitle(sourceItem);
  return storageService.createNotification({
    type: 'urgent',
    itemId: sourceItem.id,
    title: `Urgent ${sourceItem.type.toUpperCase()} Report (${sourceItem.urgencyCategory || 'priority'})`,
    message: `"${itemTitle}" was flagged as urgent and prioritized at the top of the Case Board.`,
    handoverCode: null,
    handoverCodeUsed: false,
  });
}

/** Creates a privacy notice notification when a photo contains sensitive PII. */
async function notifySensitiveImage({ sourceItem }) {
  if (!sourceItem.sensitiveImageDetected) return null;
  const itemTitle = getSafeNotificationTitle(sourceItem);
  return storageService.createNotification({
    type: 'privacy_warning',
    itemId: sourceItem.id,
    title: 'Sensitive Photo Hidden for Privacy',
    message: `Detected ${(sourceItem.sensitiveImageTypes || []).join(', ') || 'sensitive info'} in uploaded image for "${itemTitle}". Public preview was hidden.`,
    handoverCode: null,
    handoverCodeUsed: false,
  });
}

/** Creates an in-app notification summarizing top match leads safely. */
async function notifyMatches({ sourceItem, matches, allItems }) {
  if (!matches || matches.length === 0) {
    return null;
  }

  const top = matches[0];
  const candidate = allItems.find((item) => item.id === top.candidateId);
  const involvesProtected = Boolean(sourceItem.privacyProtected || candidate?.privacyProtected);

  if (involvesProtected) {
    const safeSource = getSafeNotificationTitle(sourceItem);
    return storageService.createNotification({
      type: 'match',
      itemId: sourceItem.id,
      title: 'Potential High-Value Match Detected (Details Protected)',
      message: `Matcher logged a potential lead for "${safeSource}". Match details stay hidden until ownership verification passes.`,
      handoverCode: null,
      handoverCodeUsed: false,
    });
  }

  const candidateTitle = candidate?.aiProfile?.itemName || candidate?.description?.slice(0, 40) || top.candidateId;
  const sourceTitle = getSafeNotificationTitle(sourceItem);

  return storageService.createNotification({
    type: 'match',
    itemId: sourceItem.id,
    relatedItemId: top.candidateId,
    title: `Potential Match Found (${top.score}%)`,
    message: `Matcher found ${matches.length} lead(s) between "${sourceTitle}" and "${candidateTitle}".`,
    handoverCode: null,
    handoverCodeUsed: false,
  });
}

/** Creates a verification outcome notification and issues a handover code when eligible. */
async function notifyVerification({ foundItem, claim, verdict, score }) {
  const itemTitle = getSafeNotificationTitle(foundItem);

  if (foundItem.privacyProtected && verdict === 'verified') {
    const notification = await storageService.createNotification({
      type: 'pending_in_person',
      itemId: foundItem.id,
      claimId: claim.id,
      title: `Check Passed (${score}/100) — Pending In-Person Verification`,
      message: `${claim.claimantName}'s check for "${itemTitle}" is now Pending in-person verification at a Police Station or Campus Security Desk (ownership proof + ID check required before handover code release).`,
      handoverCode: null,
      handoverCodeUsed: false,
    });
    return { notification, handoverCode: null };
  }

  if (verdict === 'verified') {
    const handoverCode = generateHandoverCode();
    const notification = await storageService.createNotification({
      type: 'verification_success',
      itemId: foundItem.id,
      claimId: claim.id,
      title: `Ownership Verified (${score}/100) — Handover Code Ready`,
      message: `${claim.claimantName} verified ownership of "${itemTitle}". Present one-time handover code ${handoverCode} to complete pickup.`,
      handoverCode,
      handoverCodeUsed: false,
    });
    return { notification, handoverCode };
  }

  const notification = await storageService.createNotification({
    type: 'verification_failed',
    itemId: foundItem.id,
    claimId: claim.id,
    title: `Verification ${verdict === 'partial' ? 'Needs Review' : 'Did Not Pass'} (${score}/100)`,
    message: `${claim.claimantName}'s verification attempt for "${itemTitle}" scored ${score}/100 (${verdict}).`,
    handoverCode: null,
    handoverCodeUsed: false,
  });

  return { notification, handoverCode: null };
}

/** Creates a notification and one-time handover code after desk verification passes. */
async function notifyInPersonVerified({ foundItem, claim, deskLabel }) {
  const itemTitle = getSafeNotificationTitle(foundItem);
  const handoverCode = generateHandoverCode();
  const notification = await storageService.createNotification({
    type: 'verification_success',
    itemId: foundItem.id,
    claimId: claim.id,
    title: 'In-Person Desk Check Passed — Handover Code Ready',
    message: `${claim.claimantName} completed in-person proof & ID verification at ${deskLabel} for "${itemTitle}". One-time handover code: ${handoverCode}.`,
    handoverCode,
    handoverCodeUsed: false,
  });
  return { notification, handoverCode };
}

/** Creates a notification confirming one-time handover redemption. */
async function notifyHandoverRedeemed({ foundItem, claimantName, handoverCode }) {
  const itemTitle = getSafeNotificationTitle(foundItem);
  return storageService.createNotification({
    type: 'handover_redeemed',
    itemId: foundItem.id,
    title: 'One-Time Handover Completed',
    message: `Handover code ${handoverCode} was redeemed for "${itemTitle}" (${claimantName}). Case closed and uploaded proof purged.`,
    handoverCode,
    handoverCodeUsed: true,
  });
}

/** Creates a notification confirming that a case was marked as returned and closed. */
async function notifyCaseReturned({ item, returnNote }) {
  const itemTitle = getSafeNotificationTitle(item);
  return storageService.createNotification({
    type: 'case_returned',
    itemId: item.id,
    title: 'Item Marked as Returned — Case Closed',
    message: `"${itemTitle}" has been marked as returned and closed.${returnNote ? ` Note: ${returnNote}` : ''}`,
    handoverCode: null,
    handoverCodeUsed: false,
  });
}

/** Creates a notification when mutual contact sharing unlocks for a verified claim. */
async function notifyContactUnlocked({ foundItem, claim }) {
  const itemTitle = getSafeNotificationTitle(foundItem);
  return storageService.createNotification({
    type: 'contact_unlocked',
    itemId: foundItem.id,
    claimId: claim.id,
    title: 'Secure Contact Exchange Unlocked',
    message: `Both finder and verified owner agreed to share contact details for "${itemTitle}". Open the Case Dossier with your secret access token to view contacts safely.`,
    handoverCode: null,
    handoverCodeUsed: false,
  });
}

module.exports = {
  notifyUrgentReport,
  notifySensitiveImage,
  notifyMatches,
  notifyVerification,
  notifyInPersonVerified,
  notifyHandoverRedeemed,
  notifyCaseReturned,
  notifyContactUnlocked,
};
