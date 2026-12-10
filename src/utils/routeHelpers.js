const storageService = require('../services/storageService');
const { isValidEntityId } = require('../middleware/securityMiddleware');
const { createHttpError } = require('./httpError');

/**
 * Validates one or more entity IDs and throws HTTP 400 on invalid format.
 * @param {Array<[string, string]>} pairs - `[id, label]` pairs to validate.
 */
function assertValidIds(pairs) {
  for (const [id, label] of pairs) {
    if (!isValidEntityId(id)) {
      throw createHttpError(400, `Invalid ${label} ID format.`);
    }
  }
}

/**
 * Validates `itemId` and loads the raw item record, or throws HTTP 400/404.
 * @param {string} itemId
 * @returns {Promise<object>}
 */
async function loadItemOrThrow(itemId) {
  assertValidIds([[itemId, 'item']]);
  const rawItem = await storageService.getRawItemById(itemId);
  if (!rawItem) {
    throw createHttpError(404, 'Item not found.');
  }
  return rawItem;
}

/**
 * Validates `itemId` and `claimId` and loads both records, or throws HTTP 400/404.
 * @param {string} itemId
 * @param {string} claimId
 * @returns {Promise<{ rawItem: object, rawClaim: object }>}
 */
async function loadItemAndClaimOrThrow(itemId, claimId) {
  assertValidIds([
    [itemId, 'item'],
    [claimId, 'claim'],
  ]);
  const rawItem = await storageService.getRawItemById(itemId);
  if (!rawItem) {
    throw createHttpError(404, 'Item not found.');
  }
  const rawClaim = await storageService.getRawClaimById(claimId);
  if (!rawClaim || rawClaim.itemId !== rawItem.id) {
    throw createHttpError(404, 'Verification claim not found.');
  }
  return { rawItem, rawClaim };
}

module.exports = {
  assertValidIds,
  loadItemOrThrow,
  loadItemAndClaimOrThrow,
};
