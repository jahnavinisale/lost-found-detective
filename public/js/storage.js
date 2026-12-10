export const TOKEN_STORAGE_KEY = 'lfd_reporter_tokens';
export const CLAIM_TOKEN_STORAGE_KEY = 'lfd_claim_tokens';
export const DRAFT_STORAGE_KEY = 'lfd_report_draft';

function readJsonMap(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}');
  } catch {
    return {};
  }
}

/**
 * Returns saved reporter access tokens keyed by item ID.
 * @returns {Record<string, string>}
 */
export function getStoredTokens() {
  return readJsonMap(TOKEN_STORAGE_KEY);
}

/**
 * Saves a reporter secret access token for an item in browser storage.
 * @param {string} itemId
 * @param {string} token
 */
export function saveReporterToken(itemId, token) {
  if (!token) return;
  const tokens = getStoredTokens();
  tokens[itemId] = token;
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
}

/**
 * Returns saved claimant access tokens keyed by claim ID.
 * @returns {Record<string, string>}
 */
export function getStoredClaimTokens() {
  return readJsonMap(CLAIM_TOKEN_STORAGE_KEY);
}

/**
 * Saves a claimant secret access token for a verification claim in browser storage.
 * @param {string} claimId
 * @param {string} token
 */
export function saveClaimToken(claimId, token) {
  if (!token) return;
  const tokens = getStoredClaimTokens();
  tokens[claimId] = token;
  localStorage.setItem(CLAIM_TOKEN_STORAGE_KEY, JSON.stringify(tokens));
}

/**
 * Removes all saved reporter and claimant tokens from this browser.
 */
export function clearStoredDeviceTokens() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(CLAIM_TOKEN_STORAGE_KEY);
}

/**
 * Saves an in-progress report draft to localStorage, or clears it if empty.
 * @param {object} draft
 */
export function saveDraftToStorage(draft) {
  const hasContent = Boolean(
    draft.description?.trim() ||
    draft.location?.trim() ||
    draft.contactDetails?.trim() ||
    draft.privateDetails?.trim()
  );
  if (hasContent) {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } else {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  }
}

/**
 * Loads a saved report draft from localStorage if valid.
 * @returns {object|null}
 */
export function loadDraftFromStorage() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    return null;
  }
}

/**
 * Removes any saved report draft from localStorage.
 */
export function clearDraftFromStorage() {
  localStorage.removeItem(DRAFT_STORAGE_KEY);
}
