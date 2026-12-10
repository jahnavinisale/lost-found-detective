async function requestJson(url, options = {}) {
  const timeoutMs = options.timeoutMs || 25000;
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

export function fetchHealth() {
  return requestJson('/api/health');
}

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

export function fetchItemDetail(id, lang = 'en') {
  const params = new URLSearchParams();
  if (lang) params.set('lang', lang);
  return requestJson(`/api/items/${encodeURIComponent(id)}?${params.toString()}`);
}

export function createItem(formData) {
  return requestJson('/api/items', {
    method: 'POST',
    body: formData,
    timeoutMs: 35000,
  });
}

export function runInvestigation(id, lang = 'en') {
  return requestJson(`/api/items/${encodeURIComponent(id)}/investigate?lang=${encodeURIComponent(lang)}`, {
    method: 'POST',
  });
}

export function updateItemStatus(id, status, reporterToken) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, reporterToken }),
  });
}

export function markItemReturned(id, { reporterToken, returnNote = '' }) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/return`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reporterToken, returnNote }),
  });
}

export function fetchClaims(id) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/claims`);
}

export function startVerification(id, claimantName, claimantContact = '') {
  return requestJson(`/api/items/${encodeURIComponent(id)}/claims/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ claimantName, claimantContact }),
  });
}

export function submitVerificationAnswers(id, claimId, { answers, proofNote = '', proofFile = null }) {
  if (proofFile || proofNote) {
    const fd = new FormData();
    fd.append('answers', JSON.stringify(answers));
    if (proofNote) fd.append('proofNote', proofNote);
    if (proofFile) fd.append('proofFile', proofFile);
    return requestJson(`/api/items/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/answer`, {
      method: 'POST',
      body: fd,
    });
  }
  return requestJson(`/api/items/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/answer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ answers }),
  });
}

export function completeInPersonVerification(id, claimId, payload) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/in-person-verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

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

export function fetchUnlockedContacts(id, claimId, accessToken) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/contact`, {
    headers: {
      'X-Access-Token': accessToken,
    },
  });
}

export function redeemHandoverCode(id, handoverCode) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/handover/redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handoverCode }),
  });
}

export function fetchNotifications() {
  return requestJson('/api/notifications');
}

export function markNotificationRead(id) {
  return requestJson(`/api/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH',
  });
}

export function markAllNotificationsRead() {
  return requestJson('/api/notifications/read-all', {
    method: 'POST',
  });
}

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

export function fetchMyCases({ tokens = {}, lang = 'en' } = {}) {
  return requestJson('/api/items/my-cases', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tokens, lang }),
  });
}
