const storageService = require('../services/storageService');
const privacyService = require('../services/privacyService');

/**
 * Persists a sanitized agent activity log entry.
 * @param {string} agent
 * @param {string} action
 * @param {string} details
 * @param {string|null} [itemId]
 * @param {string} [status]
 * @returns {Promise<object>}
 */
async function logAgentAction(agent, action, details, itemId = null, status = 'info') {
  return storageService.addActivity({
    agent,
    action: privacyService.redactIdNumbers(action),
    details: privacyService.redactIdNumbers(details),
    itemId,
    status,
  });
}

/**
 * Returns a privacy-safe display label for an item suitable for notifications and logs.
 * @param {object} item
 * @returns {string}
 */
function getSafeLabel(item) {
  if (item.privacyProtected) {
    return `Protected ${privacyService.getCategoryLabel(item.highValueCategory)} (${item.broadArea || 'General area'})`;
  }
  return item.aiProfile?.itemName || item.id;
}

module.exports = {
  logAgentAction,
  getSafeLabel,
};
