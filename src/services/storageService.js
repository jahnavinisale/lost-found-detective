const fs = require('fs/promises');
const fsSync = require('fs');
const crypto = require('crypto');
const config = require('../config');
const privacyService = require('./privacyService');

const MAX_VERIFICATION_ATTEMPTS = 3;
const MAX_ACTIVITY_LOG_ENTRIES = 200;
const ENTITY_ID_RANDOM_BYTES = 6;

const DEFAULT_STORE = {
  items: [],
  claims: [],
  notifications: [],
  activityLog: [],
};

let writeQueue = Promise.resolve();

function ensureStoreExists() {
  if (!fsSync.existsSync(config.dataDir)) {
    fsSync.mkdirSync(config.dataDir, { recursive: true });
  }
  if (!fsSync.existsSync(config.dataFile)) {
    fsSync.writeFileSync(config.dataFile, JSON.stringify(DEFAULT_STORE, null, 2), 'utf8');
  }
}

async function readStore() {
  ensureStoreExists();
  const raw = await fs.readFile(config.dataFile, 'utf8');
  try {
    const parsed = JSON.parse(raw);
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      claims: Array.isArray(parsed.claims) ? parsed.claims : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      activityLog: Array.isArray(parsed.activityLog) ? parsed.activityLog : [],
    };
  } catch {
    return { ...DEFAULT_STORE };
  }
}

function writeStore(store) {
  ensureStoreExists();
  const next = writeQueue.then(async () => {
    const payload = JSON.stringify(store, null, 2);
    const tempFile = `${config.dataFile}.tmp`;
    await fs.writeFile(tempFile, payload, 'utf8');
    try {
      await fs.rename(tempFile, config.dataFile);
    } catch {
      // Fallback for Windows/OneDrive file locks during atomic rename.
      await fs.writeFile(config.dataFile, payload, 'utf8');
      await fs.rm(tempFile, { force: true }).catch(() => {});
    }
  });
  writeQueue = next.catch(() => {});
  return next;
}

/**
 * Projects an internal item record to a public-safe DTO.
 * Never includes privateDetails, reporterToken, or server disk paths.
 * For privacyProtected (high-value) items, strictly redacts photos, exact location,
 * contact details, distinctive description, exact time, and pre-verification match details.
 */
function toPublicItem(item) {
  if (!item) return null;
  const {
    privateDetails,
    contactDetails,
    reporterToken,
    imageDiskPath,
    ...publicFields
  } = item;

  const hasPrivateDetails = Boolean(privateDetails && privateDetails.trim().length > 0);
  const hasContactDetails = Boolean(contactDetails && contactDetails.trim().length > 0);

  if (item.privacyProtected) {
    const categoryLabel = privacyService.getCategoryLabel(item.highValueCategory);
    const broadArea = item.broadArea || privacyService.toBroadArea(item.locationEn || item.location);
    const eventDate = item.eventDate || privacyService.toDateOnly(item.eventTime);
    const safeTitle = `Privacy-Protected ${categoryLabel}`;

    return {
      id: item.id,
      type: item.type,
      status: item.status,
      privacyProtected: true,
      highValueCategory: item.highValueCategory || 'high_value',
      highValueLabel: categoryLabel,
      isUrgent: Boolean(item.isUrgent),
      urgencyCategory: item.urgencyCategory || null,
      description: `${safeTitle} (${item.type})`,
      descriptionEn: `${safeTitle} (${item.type})`,
      location: broadArea,
      locationEn: broadArea,
      broadArea,
      eventTime: eventDate,
      eventDate,
      reporterName: 'Protected Reporter',
      imageUrl: null,
      publicImageHidden: true,
      sensitiveImageDetected: Boolean(item.sensitiveImageDetected),
      sensitiveImageTypes: Array.isArray(item.sensitiveImageTypes) ? item.sensitiveImageTypes : [],
      sensitiveImageWarning: 'Photos, exact location, contact details, and distinctive description are hidden for high-value privacy protection.',
      hasPrivateDetails,
      hasContactDetails,
      matches: [],
      matchCount: Array.isArray(item.matches) ? item.matches.length : 0,
      matchesHiddenUntilVerified: true,
      sourceLanguage: item.sourceLanguage || 'en',
      aiProfile: {
        category: categoryLabel,
        itemName: safeTitle,
        colors: [],
        brandOrModel: 'Protected',
        publicClues: [],
        summary: 'Public view restricted to category, broad area, and date.',
        isUrgent: Boolean(item.isUrgent),
        urgencyCategory: item.urgencyCategory || null,
        aiAnalyzed: Boolean(item.aiProfile?.aiAnalyzed),
      },
      createdAt: item.createdAt,
      returnedAt: item.returnedAt || null,
    };
  }

  const sensitiveDetected = Boolean(item.sensitiveImageDetected);
  return {
    ...publicFields,
    imageUrl: sensitiveDetected ? null : publicFields.imageUrl,
    publicImageHidden: sensitiveDetected && Boolean(publicFields.imageUrl),
    hasPrivateDetails,
    hasContactDetails,
  };
}

/**
 * Projects an internal claim record to a public-safe DTO.
 * Keeps claimant answers, contact details, access tokens, proof files, and handover codes off public feeds.
 */
function toPublicClaim(claim) {
  if (!claim) return null;
  const {
    proofStatement,
    answers,
    handoverCode,
    proofFileDiskPath,
    proofFileUrl,
    proofNote,
    claimantContact,
    claimAccessToken,
    ...publicFields
  } = claim;
  return {
    ...publicFields,
    finderConsent: Boolean(claim.finderConsent),
    ownerConsent: Boolean(claim.ownerConsent),
    contactUnlocked: Boolean(claim.finderConsent && claim.ownerConsent && claim.verdict === 'verified'),
    proofSubmitted: Boolean(proofFileDiskPath || proofNote || claim.proofSubmitted),
    proofDeletedAt: claim.proofDeletedAt || null,
    handoverCodeIssued: Boolean(handoverCode),
  };
}

function generateId(prefix) {
  return `${prefix}_${crypto.randomBytes(ENTITY_ID_RANDOM_BYTES).toString('hex')}`;
}

function sortPublicItems(items) {
  const rank = (item) => {
    const isClosed = item.status === 'resolved' || item.status === 'returned';
    if (!isClosed && item.isUrgent) return 0;
    if (!isClosed) return 1;
    return 2;
  };
  return [...items].sort((a, b) => {
    const rankDiff = rank(a) - rank(b);
    if (rankDiff !== 0) return rankDiff;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
}

async function getAllRawItems() {
  const store = await readStore();
  return store.items;
}

async function getAllPublicItems() {
  const items = await getAllRawItems();
  return sortPublicItems(items.map(toPublicItem));
}

async function getRawItemById(id) {
  const items = await getAllRawItems();
  return items.find((item) => item.id === id) || null;
}

async function getPublicItemById(id) {
  const item = await getRawItemById(id);
  return toPublicItem(item);
}

async function createItem(itemData) {
  const store = await readStore();
  const item = {
    id: generateId('item'),
    status: 'open',
    matches: [],
    createdAt: new Date().toISOString(),
    ...itemData,
  };
  store.items.push(item);
  await writeStore(store);
  return item;
}

async function updateItem(id, updater) {
  const store = await readStore();
  const index = store.items.findIndex((item) => item.id === id);
  if (index === -1) return null;
  const updated = typeof updater === 'function'
    ? updater(store.items[index])
    : { ...store.items[index], ...updater };
  store.items[index] = updated;
  await writeStore(store);
  return updated;
}

async function getClaimsByItemId(itemId) {
  const store = await readStore();
  return store.claims
    .filter((claim) => claim.itemId === itemId)
    .map(toPublicClaim)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

async function getRawClaimById(claimId) {
  const store = await readStore();
  return store.claims.find((claim) => claim.id === claimId) || null;
}

async function getRawClaimsByItemId(itemId) {
  const store = await readStore();
  return store.claims.filter((claim) => claim.itemId === itemId);
}

async function getAttemptStatsForItem(itemId) {
  const claims = await getRawClaimsByItemId(itemId);
  const attemptsUsed = claims.length;
  return {
    maxAttempts: MAX_VERIFICATION_ATTEMPTS,
    attemptsUsed,
    attemptsRemaining: Math.max(0, MAX_VERIFICATION_ATTEMPTS - attemptsUsed),
    locked: attemptsUsed >= MAX_VERIFICATION_ATTEMPTS,
  };
}

async function createClaim(claimData) {
  const store = await readStore();
  const claim = {
    id: generateId('claim'),
    createdAt: new Date().toISOString(),
    ...claimData,
  };
  store.claims.push(claim);
  await writeStore(store);
  return claim;
}

async function updateClaim(claimId, updater) {
  const store = await readStore();
  const index = store.claims.findIndex((claim) => claim.id === claimId);
  if (index === -1) return null;
  const updated = typeof updater === 'function'
    ? updater(store.claims[index])
    : { ...store.claims[index], ...updater };
  store.claims[index] = updated;
  await writeStore(store);
  return updated;
}

/**
 * Deletes uploaded verification proof files from disk and clears proof paths
 * from the JSON store when a case closes.
 */
async function purgeProofFilesForItem(itemId) {
  const store = await readStore();
  const filesToDelete = [];
  let changed = false;

  store.claims = store.claims.map((claim) => {
    if (claim.itemId !== itemId) return claim;
    if (claim.proofFileDiskPath) {
      filesToDelete.push(claim.proofFileDiskPath);
    }
    if (claim.proofFileDiskPath || claim.proofFileUrl || claim.proofNote) {
      changed = true;
      const { proofFileDiskPath, proofFileUrl, proofNote, ...rest } = claim;
      return {
        ...rest,
        proofDeletedAt: new Date().toISOString(),
      };
    }
    return claim;
  });

  if (changed) {
    await writeStore(store);
  }

  for (const filePath of filesToDelete) {
    await fs.rm(filePath, { force: true }).catch(() => {});
  }

  return filesToDelete.length;
}

async function getNotifications() {
  const store = await readStore();
  return [...store.notifications].sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
  );
}

async function createNotification(notificationData) {
  const store = await readStore();
  const notification = {
    id: generateId('notif'),
    read: false,
    createdAt: new Date().toISOString(),
    ...notificationData,
  };
  store.notifications.push(notification);
  await writeStore(store);
  return notification;
}

async function markNotificationRead(id) {
  const store = await readStore();
  const index = store.notifications.findIndex((n) => n.id === id);
  if (index === -1) return null;
  store.notifications[index] = { ...store.notifications[index], read: true };
  await writeStore(store);
  return store.notifications[index];
}

async function markAllNotificationsRead() {
  const store = await readStore();
  store.notifications = store.notifications.map((n) => ({ ...n, read: true }));
  await writeStore(store);
  return store.notifications;
}

async function markHandoverCodeUsedInNotifications(itemId, handoverCode) {
  const store = await readStore();
  let changed = false;
  store.notifications = store.notifications.map((n) => {
    if (n.itemId === itemId && n.handoverCode === handoverCode) {
      changed = true;
      return { ...n, handoverCodeUsed: true };
    }
    return n;
  });
  if (changed) {
    await writeStore(store);
  }
}

async function getActivities({ agent, itemId } = {}) {
  const store = await readStore();
  let list = [...store.activityLog];
  if (agent && agent !== 'all') {
    list = list.filter((entry) => entry.agent.toLowerCase() === String(agent).toLowerCase());
  }
  if (itemId) {
    list = list.filter((entry) => entry.itemId === itemId);
  }
  return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

async function addActivity(activityData) {
  const store = await readStore();
  const entry = {
    id: generateId('act'),
    status: 'info',
    createdAt: new Date().toISOString(),
    ...activityData,
  };
  store.activityLog.push(entry);
  if (store.activityLog.length > MAX_ACTIVITY_LOG_ENTRIES) {
    store.activityLog = store.activityLog.slice(-MAX_ACTIVITY_LOG_ENTRIES);
  }
  await writeStore(store);
  return entry;
}

module.exports = {
  MAX_VERIFICATION_ATTEMPTS,
  toPublicItem,
  toPublicClaim,
  getAllRawItems,
  getAllPublicItems,
  getRawItemById,
  getPublicItemById,
  createItem,
  updateItem,
  getClaimsByItemId,
  getRawClaimById,
  getRawClaimsByItemId,
  getAttemptStatsForItem,
  createClaim,
  updateClaim,
  purgeProofFilesForItem,
  getNotifications,
  createNotification,
  markNotificationRead,
  markAllNotificationsRead,
  markHandoverCodeUsedInNotifications,
  getActivities,
  addActivity,
};
