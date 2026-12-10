async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export function fetchHealth() {
  return requestJson('/api/health');
}

export function fetchItems({ type = 'all', q = '' } = {}) {
  const params = new URLSearchParams();
  if (type === 'lost' || type === 'found') {
    params.set('type', type);
  } else if (type === 'resolved') {
    params.set('status', 'resolved');
  }
  if (q.trim()) {
    params.set('q', q.trim());
  }
  const query = params.toString();
  return requestJson(`/api/items${query ? `?${query}` : ''}`);
}

export function fetchItemDetail(id) {
  return requestJson(`/api/items/${encodeURIComponent(id)}`);
}

export function createItem(formData) {
  return requestJson('/api/items', {
    method: 'POST',
    body: formData,
  });
}

export function runInvestigation(id) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/investigate`, {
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

export function fetchClaims(id) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/claims`);
}

export function submitClaim(id, payload) {
  return requestJson(`/api/items/${encodeURIComponent(id)}/claims`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
