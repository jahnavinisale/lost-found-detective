const storageService = require('../services/storageService');
const privacyService = require('../services/privacyService');
const { createHttpError } = require('../utils/httpError');
const notifierAgent = require('./notifierAgent');
const { logAgentAction, getSafeLabel } = require('./agentLogger');

const SAFETY_TIP = 'Safety tip: Meet in a public place or campus security desk, and never pay money to get an item back.';

const DESK_LABELS = {
  police_station: 'Police Station',
  campus_security: 'Campus Security Desk',
};

/**
 * Resolves the verified participant role (`finder` or `owner`) from a secret token.
 * @param {object} rawItem
 * @param {object} rawClaim
 * @param {string} accessToken
 * @returns {'finder'|'owner'|null}
 */
function resolveParticipantRole(rawItem, rawClaim, accessToken) {
  const token = String(accessToken || '').trim();
  if (!token) return null;
  if (rawItem.reporterToken && token === rawItem.reporterToken) return 'finder';
  if (rawClaim.claimAccessToken && token === rawClaim.claimAccessToken) return 'owner';
  return null;
}

/**
 * Ensures the claim is eligible for contact sharing based on privacy mode and verification state.
 * @param {object} rawItem
 * @param {object} rawClaim
 */
function assertContactEligible(rawItem, rawClaim) {
  if (rawItem.privacyProtected) {
    if (!rawClaim.inPersonVerified || rawClaim.verdict !== 'verified') {
      throw createHttpError(
        403,
        'For high-value items, contact exchange unlocks only after the desk confirms in-person verification.'
      );
    }
    return;
  }
  if (rawClaim.verdict !== 'verified') {
    throw createHttpError(403, 'Claimant must pass verification before sharing contact details.');
  }
}

/**
 * Records in-person proof and ID verification at a security desk and issues a handover code.
 * @param {object} rawItem
 * @param {object} rawClaim
 * @param {{ deskType: string, officerName?: string, ownershipProofChecked: boolean, idVerified: boolean, deskNotes?: string }} payload
 * @returns {Promise<object>}
 */
async function completeInPersonVerification(
  rawItem,
  rawClaim,
  { deskType, officerName = 'Duty Officer', ownershipProofChecked, idVerified, deskNotes = '' }
) {
  if (!DESK_LABELS[deskType]) {
    throw createHttpError(400, 'Desk type must be "police_station" or "campus_security".');
  }
  if (ownershipProofChecked !== true || idVerified !== true) {
    throw createHttpError(400, 'Both ownership proof and government ID must be checked in person.');
  }
  if (rawClaim.verdict !== 'pending_in_person' && rawClaim.inPersonStatus !== 'pending_desk_check') {
    throw createHttpError(409, 'This claim is not awaiting in-person verification.');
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

  await logAgentAction(
    'Orchestrator',
    `Completed in-person verification at ${deskLabel}`,
    'Checked ownership proof and ID (without storing ID numbers); cleared for one-time code handover.',
    rawItem.id,
    'success'
  );

  await logAgentAction(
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

/**
 * Redeems a one-time handover code once, closes the item, and purges uploaded proof files.
 * @param {object} rawItem
 * @param {string} code
 * @returns {Promise<object>}
 */
async function redeemHandoverCode(rawItem, code) {
  if (rawItem.status === 'returned') {
    throw createHttpError(409, 'This case is already marked as returned and closed.');
  }
  const normalizedCode = String(code || '').trim().toUpperCase();
  const claims = await storageService.getRawClaimsByItemId(rawItem.id);
  const matchingClaim = claims.find(
    (c) => c.handoverCode && c.handoverCode.toUpperCase() === normalizedCode
  );

  if (!matchingClaim) {
    throw createHttpError(400, 'Invalid handover code for this item.');
  }
  if (rawItem.privacyProtected && !matchingClaim.inPersonVerified) {
    throw createHttpError(
      403,
      'In-person verification at a Police Station or Campus Security Desk is required before handover.'
    );
  }
  if (matchingClaim.handoverCodeUsed) {
    throw createHttpError(409, 'This one-time handover code has already been redeemed.');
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

  await logAgentAction(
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

/**
 * Marks a report as returned, closes the case, and deletes any uploaded proof files.
 * @param {object} rawItem
 * @param {{ returnNote?: string }} [options]
 * @returns {Promise<object>}
 */
async function markAsReturned(rawItem, { returnNote = '' } = {}) {
  if (rawItem.status === 'returned') {
    throw createHttpError(409, 'This case is already marked as returned and closed.');
  }

  const cleanNote = privacyService.redactIdNumbers(returnNote);
  const updatedItem = await storageService.updateItem(rawItem.id, {
    status: 'returned',
    returnedAt: new Date().toISOString(),
    returnNote: cleanNote,
  });

  const purgedCount = await storageService.purgeProofFilesForItem(rawItem.id);

  await logAgentAction(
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

  await logAgentAction(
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

/**
 * Records explicit contact-sharing consent for the token-verified finder or owner.
 * @param {object} rawItem
 * @param {object} rawClaim
 * @param {{ accessToken: string, contactDetails?: string }} payload
 * @returns {Promise<object>}
 */
async function agreeToShareContact(rawItem, rawClaim, { accessToken, contactDetails = '' }) {
  const role = resolveParticipantRole(rawItem, rawClaim, accessToken);
  if (!role) {
    throw createHttpError(403, 'Valid secret access token for this finder or owner is required.');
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

  await logAgentAction(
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
    await logAgentAction(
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

/**
 * Returns private contact details strictly when both parties have consented and token matches.
 * @param {object} rawItem
 * @param {object} rawClaim
 * @param {{ accessToken: string }} payload
 * @returns {Promise<object>}
 */
async function getUnlockedContacts(rawItem, rawClaim, { accessToken }) {
  const role = resolveParticipantRole(rawItem, rawClaim, accessToken);
  if (!role) {
    throw createHttpError(403, 'Forbidden: secret access token does not match this report or claim.');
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
  completeInPersonVerification,
  agreeToShareContact,
  getUnlockedContacts,
  redeemHandoverCode,
  markAsReturned,
};
