const DEFAULT_TIMEOUT_MS = 25000;
const UPLOAD_TIMEOUT_MS = 35000;

async function requestJson(url, options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(data.error || `Request failed (${response.status})`);
      err.status = response.status;
      err.isRetryable = response.status >= 500;
      throw err;
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError' || err instanceof TypeError) {
      const netErr = new Error('Network error or request timed out.');
      netErr.isRetryable = true;
      throw netErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function postJson(url, payload) {
  return requestJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

/** Fetches server health status and case counters. */
export function fetchHealth() {
  return requestJson('/api/health');
}

/** Fetches filtered public case items localized for the viewer. */
export function fetchItems({ type = 'all', q = '', lang = 'en' } = {}) {
  const params = new URLSearchParams();
  if (type === 'lost' || type === 'found') {
    params.set('type', type);
  } else if (type === 'resolved') {
    params.set('status', 'resolved');
  }
  if (q.trim()) {
    params.set('q', q.trim());
  }
  if (lang) {
    params.set('lang', lang);
  }
  const query = params.toString();
  return requestJson(`/api/items${query ? `?${query}` : ''}`);
}

/** Fetches public detail and visible match leads for a single case item. */
export function fetchItemDetail(id, lang = 'en') {
  const params = new URLSearchParams();
  if (lang) params.set('lang', lang);
  return requestJson(`/api/items/${encodeURIComponent(id)}?${params.toString()}`);
}

/** Submits a new lost or found report multipart form. */
export function createItem(formData) {
  return requestJson('/api/items', {
    method: 'POST',
    body: formData,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
}

/** Re-runs Matcher investigation for a report. */
export function runInvestigation(id, lang = 'en') {
  return requestJson(`/api/items/${encodeURIComponent(id)}/investigate?lang=${encodeURIComponent(lang)}`, {
    method: 'POST',
  });
}

/** Marks an item as returned and closes the case. */
export function markItemReturned(id, { reporterToken, returnNote = '' }) {
  return postJson(`/api/items/${encodeURIComponent(id)}/return`, { reporterToken, returnNote });
}

/** Fetches public claim summaries and attempt counts for a found item. */
export function fetchClaims(id) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/claims`);
}

/** Starts a 3-question ownership verification challenge on a found item. */
export function startVerification(id, claimantName, claimantContact = '') {
  return postJson(`/api/items/${encodeURIComponent(id)}/claims/start`, { claimantName, claimantContact });
}

/** Submits answers and optional proof for an active verification challenge. */
export function submitVerificationAnswers(id, claimId, { answers, proofNote = '', proofFile = null }) {
  const url = `/api/items/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/answer`;
  if (proofFile || proofNote) {
    const fd = new FormData();
    fd.append('answers', JSON.stringify(answers));
    if (proofNote) fd.append('proofNote', proofNote);
    if (proofFile) fd.append('proofFile', proofFile);
    return requestJson(url, { method: 'POST', body: fd });
  }
  return postJson(url, { answers });
}

/** Records Security Desk in-person verification approval. */
export function completeInPersonVerification(id, claimId, payload) {
  return postJson(`/api/items/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/in-person-verify`, payload);
}

/** Records explicit contact-sharing consent using the participant's secret access token. */
export function agreeToShareContact(id, claimId, { accessToken, contactDetails = '' }) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/contact-consent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Access-Token': accessToken,
    },
    body: JSON.stringify({ contactDetails }),
  });
}

/** Retrieves unlocked finder/owner contacts when both parties have consented. */
export function fetchUnlockedContacts(id, claimId, accessToken) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/contact`, {
    headers: {
      'X-Access-Token': accessToken,
    },
  });
}

/** Redeems a one-time handover code to close a verified case. */
export function redeemHandoverCode(id, handoverCode) {
  return postJson(`/api/items/${encodeURIComponent(id)}/handover/redeem`, { handoverCode });
}

/** Fetches in-app notifications and unread count. */
export function fetchNotifications() {
  return requestJson('/api/notifications');
}

/** Marks a single notification as read. */
export function markNotificationRead(id) {
  return requestJson(`/api/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH',
  });
}

/** Marks all notifications as read. */
export function markAllNotificationsRead() {
  return requestJson('/api/notifications/read-all', {
    method: 'POST',
  });
}

/** Fetches agent activity logs filtered by agent or item ID. */
export function fetchActivities(agent = 'all', itemId = '') {
  const params = new URLSearchParams();
  if (agent && agent !== 'all') {
    params.set('agent', agent);
  }
  if (itemId) {
    params.set('itemId', itemId);
  }
  const query = params.toString();
  return requestJson(`/api/activity${query ? `?${query}` : ''}`);
}

/** Fetches only the reports matching browser-saved reporter access tokens. */
export function fetchMyCases({ tokens = {}, lang = 'en' } = {}) {
  return postJson('/api/items/my-cases', { tokens, lang });
}
