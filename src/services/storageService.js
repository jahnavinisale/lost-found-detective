const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');

const DEFAULT_STORE = { items: [], claims: [] };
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
    };
  } catch {
    return { items: [], claims: [] };
  }
}

function writeStore(store) {
  ensureStoreExists();
  writeQueue = writeQueue.then(async () => {
    const tempFile = `${config.dataFile}.tmp`;
    await fs.writeFile(tempFile, JSON.stringify(store, null, 2), 'utf8');
    await fs.rename(tempFile, config.dataFile);
  });
  return writeQueue;
}

/**
 * Projects an internal item record to a public-safe DTO.
 * Never includes privateDetails or reporterToken.
 */
function toPublicItem(item) {
  if (!item) return null;
  const { privateDetails, reporterToken, imageDiskPath, ...publicFields } = item;
  return {
    ...publicFields,
    hasPrivateDetails: Boolean(privateDetails && privateDetails.trim().length > 0),
  };
}

/**
 * Projects an internal claim record to a public-safe DTO.
 * Keeps claimant secret proof and finder private details off public feeds.
 */
function toPublicClaim(claim) {
  if (!claim) return null;
  const { proofStatement, ...publicFields } = claim;
  return publicFields;
}

function generateId(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

async function getAllRawItems() {
  const store = await readStore();
  return store.items;
}

async function getAllPublicItems() {
  const items = await getAllRawItems();
  return items
    .map(toPublicItem)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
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

async function createClaim(claimData) {
  const store = await readStore();
  const claim = {
    id: generateId('claim'),
    createdAt: new Date().toISOString(),
    ...claimData,
  };
  store.claims.push(claim);
  await writeStore(store);
  return toPublicClaim(claim);
}

module.exports = {
  toPublicItem,
  toPublicClaim,
  getAllRawItems,
  getAllPublicItems,
  getRawItemById,
  getPublicItemById,
  createItem,
  updateItem,
  getClaimsByItemId,
  createClaim,
};
