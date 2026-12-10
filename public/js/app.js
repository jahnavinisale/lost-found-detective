import * as api from './api.js';

const TOKEN_STORAGE_KEY = 'lfd_reporter_tokens';

const state = {
  filter: 'all',
  search: '',
  items: [],
  activeItemId: null,
};

const els = {
  statLost: document.getElementById('statLost'),
  statFound: document.getElementById('statFound'),
  statResolved: document.getElementById('statResolved'),
  aiStatusBadge: document.getElementById('aiStatusBadge'),
  reportForm: document.getElementById('reportForm'),
  typeButtons: document.querySelectorAll('.toggle-btn'),
  itemType: document.getElementById('itemType'),
  itemImage: document.getElementById('itemImage'),
  uploadPlaceholder: document.getElementById('uploadPlaceholder'),
  imagePreviewWrap: document.getElementById('imagePreviewWrap'),
  imagePreview: document.getElementById('imagePreview'),
  clearImageBtn: document.getElementById('clearImageBtn'),
  eventTime: document.getElementById('eventTime'),
  privateDetailsGroup: document.getElementById('privateDetailsGroup'),
  privateDetails: document.getElementById('privateDetails'),
  formMessage: document.getElementById('formMessage'),
  submitReportBtn: document.getElementById('submitReportBtn'),
  filterButtons: document.querySelectorAll('.filter-btn'),
  searchInput: document.getElementById('searchInput'),
  casesGrid: document.getElementById('casesGrid'),
  emptyState: document.getElementById('emptyState'),
  dossierModal: document.getElementById('dossierModal'),
  modalBackdrop: document.getElementById('modalBackdrop'),
  closeModalBtn: document.getElementById('closeModalBtn'),
  dossierContent: document.getElementById('dossierContent'),
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateTime(value) {
  if (!value) return 'Unknown time';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return escapeHtml(value);
  return date.toLocaleString();
}

function getStoredTokens() {
  try {
    return JSON.parse(localStorage.getItem(TOKEN_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveReporterToken(itemId, token) {
  if (!token) return;
  const tokens = getStoredTokens();
  tokens[itemId] = token;
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
}

function setDefaultDateTime() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  els.eventTime.value = now.toISOString().slice(0, 16);
}

function showFormMessage(message, kind) {
  els.formMessage.textContent = message;
  els.formMessage.className = `form-message ${kind}`;
  els.formMessage.classList.remove('hidden');
}

function hideFormMessage() {
  els.formMessage.classList.add('hidden');
}

function setReportType(type) {
  els.itemType.value = type;
  els.typeButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.type === type);
  });
  const isFound = type === 'found';
  els.privateDetailsGroup.classList.toggle('hidden', !isFound);
  if (!isFound) {
    els.privateDetails.value = '';
  }
}

function clearImageSelection() {
  els.itemImage.value = '';
  els.imagePreview.src = '';
  els.imagePreviewWrap.classList.add('hidden');
  els.uploadPlaceholder.classList.remove('hidden');
}

async function refreshHealth() {
  try {
    const health = await api.fetchHealth();
    els.statLost.textContent = health.counts.lost;
    els.statFound.textContent = health.counts.found;
    els.statResolved.textContent = health.counts.resolved;

    if (health.geminiConfigured) {
      els.aiStatusBadge.textContent = `AI Detective: ${health.geminiModel}`;
      els.aiStatusBadge.className = 'ai-badge ai-badge--ok';
    } else {
      els.aiStatusBadge.textContent = 'Basic Mode (Set GEMINI_API_KEY)';
      els.aiStatusBadge.className = 'ai-badge ai-badge--warn';
    }
  } catch {
    els.aiStatusBadge.textContent = 'Server Offline';
    els.aiStatusBadge.className = 'ai-badge ai-badge--warn';
  }
}

function renderCases(items) {
  if (!items.length) {
    els.casesGrid.innerHTML = '';
    els.emptyState.classList.remove('hidden');
    return;
  }

  els.emptyState.classList.add('hidden');
  els.casesGrid.innerHTML = items
    .map((item) => {
      const title = item.aiProfile?.itemName || item.description.slice(0, 48);
      const matchCount = Array.isArray(item.matches) ? item.matches.length : 0;
      const thumb = item.imageUrl
        ? `<img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(title)}" />`
        : `<div class="case-thumb-empty">No photo attached</div>`;

      return `
        <article class="case-card">
          <div class="case-thumb">${thumb}</div>
          <div class="case-body">
            <div class="badge-row">
              <span class="badge badge--${escapeHtml(item.type)}">${escapeHtml(item.type)}</span>
              ${item.status === 'resolved' ? '<span class="badge badge--resolved">Resolved</span>' : ''}
              ${item.hasPrivateDetails ? '<span class="badge badge--secret">🔒 Secret Marks Protected</span>' : ''}
            </div>
            <h3 class="case-title">${escapeHtml(title)}</h3>
            <p class="case-desc">${escapeHtml(item.description)}</p>
            <div class="case-meta">
              <span>📍 ${escapeHtml(item.location)}</span>
              <span>🕒 ${escapeHtml(formatDateTime(item.eventTime))}</span>
            </div>
            <div class="case-footer">
              <span class="lead-count">${matchCount} lead${matchCount === 1 ? '' : 's'}</span>
              <button type="button" class="btn-secondary open-dossier-btn" data-id="${escapeHtml(item.id)}">
                Inspect Case
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  document.querySelectorAll('.open-dossier-btn').forEach((btn) => {
    btn.addEventListener('click', () => openDossier(btn.dataset.id));
  });
}

async function refreshBoard() {
  try {
    const [{ items }] = await Promise.all([
      api.fetchItems({ type: state.filter, q: state.search }),
      refreshHealth(),
    ]);
    state.items = items;
    renderCases(items);
  } catch (err) {
    els.casesGrid.innerHTML = `<p class="form-message error">${escapeHtml(err.message)}</p>`;
  }
}

function renderMatchesSection(matches) {
  if (!matches.length) {
    return '<p class="subtitle">No opposite-type leads matched yet. Click "Run AI Matchmaker" as new items arrive.</p>';
  }

  return matches
    .map((m) => {
      const candidate = m.candidate;
      const title = candidate.aiProfile?.itemName || candidate.description.slice(0, 50);
      return `
        <div class="match-card">
          <div class="match-head">
            <strong>${escapeHtml(candidate.type.toUpperCase())}: ${escapeHtml(title)}</strong>
            <span class="score-pill">${escapeHtml(m.score)}% &bull; ${escapeHtml(m.confidenceLabel)}</span>
          </div>
          <p class="case-desc">${escapeHtml(m.reasoning)}</p>
          <div class="case-meta" style="margin-top:6px;">
            <span>📍 ${escapeHtml(candidate.location)} &bull; 🕒 ${escapeHtml(formatDateTime(candidate.eventTime))}</span>
          </div>
          <div style="margin-top:8px;">
            <button type="button" class="btn-secondary jump-case-btn" data-id="${escapeHtml(candidate.id)}">
              Open Matched Case
            </button>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderClaimsSection(claims) {
  if (!claims.length) {
    return '<p class="subtitle">No ownership claims submitted yet.</p>';
  }

  return claims
    .map(
      (c) => `
      <div class="claim-card">
        <div class="match-head">
          <strong>${escapeHtml(c.claimantName)}</strong>
          <strong class="verdict-${escapeHtml(c.verdict)}">${escapeHtml(c.verdict.toUpperCase())} (${escapeHtml(c.confidence)}%)</strong>
        </div>
        <p class="case-desc">${escapeHtml(c.feedback)}</p>
        <div class="case-meta" style="margin-top:4px;">
          <span>Checked ${escapeHtml(formatDateTime(c.createdAt))}</span>
        </div>
      </div>
    `
    )
    .join('');
}

async function openDossier(itemId) {
  state.activeItemId = itemId;
  els.dossierContent.innerHTML = '<p>Loading detective dossier...</p>';
  els.dossierModal.classList.remove('hidden');

  try {
    const [{ item, matches }, { claims }] = await Promise.all([
      api.fetchItemDetail(itemId),
      api.fetchClaims(itemId),
    ]);

    const tokens = getStoredTokens();
    const myToken = tokens[item.id];
    const clues = item.aiProfile?.publicClues || [];
    const colors = item.aiProfile?.colors || [];

    els.dossierContent.innerHTML = `
      <div class="dossier-top">
        <div>
          ${
            item.imageUrl
              ? `<img class="dossier-img" src="${escapeHtml(item.imageUrl)}" alt="Evidence photo" />`
              : `<div class="dossier-img case-thumb-empty" style="display:grid;place-items:center;">No photo uploaded</div>`
          }
        </div>
        <div>
          <div class="badge-row" style="margin-bottom:8px;">
            <span class="badge badge--${escapeHtml(item.type)}">${escapeHtml(item.type)}</span>
            <span class="badge badge--resolved">${escapeHtml(item.status)}</span>
            ${item.hasPrivateDetails ? '<span class="badge badge--secret">🔒 Secret Marks Stored Server-Side</span>' : ''}
          </div>
          <h2 id="dossierTitle" style="margin:0 0 8px;">${escapeHtml(item.aiProfile?.itemName || 'Case Dossier')}</h2>
          <p style="margin:0 0 10px; line-height:1.45;">${escapeHtml(item.description)}</p>
          <div class="case-meta">
            <span>📍 <strong>Location:</strong> ${escapeHtml(item.location)}</span>
            <span>🕒 <strong>Time:</strong> ${escapeHtml(formatDateTime(item.eventTime))}</span>
            <span>👤 <strong>Reported by:</strong> ${escapeHtml(item.reporterName)}</span>
            <span>🏷️ <strong>Category / Brand:</strong> ${escapeHtml(item.aiProfile?.category || 'Other')} / ${escapeHtml(item.aiProfile?.brandOrModel || 'Unknown')}</span>
          </div>
          <div class="clue-chips">
            ${colors.map((c) => `<span class="chip">Color: ${escapeHtml(c)}</span>`).join('')}
            ${clues.map((c) => `<span class="chip">${escapeHtml(c)}</span>`).join('')}
          </div>
          ${
            myToken
              ? `<div style="margin-top:12px;">
                  <button type="button" id="toggleStatusBtn" class="btn-secondary">
                    ${item.status === 'open' ? 'Mark Case Resolved' : 'Reopen Case'}
                  </button>
                </div>`
              : ''
          }
        </div>
      </div>

      <div class="dossier-section">
        <div class="dossier-section-head">
          <h3>Detective Leads</h3>
          <button type="button" id="runMatchBtn" class="btn-secondary">Run AI Matchmaker</button>
        </div>
        <div id="matchesList">${renderMatchesSection(matches)}</div>
      </div>

      ${
        item.type === 'found'
          ? `
        <div class="dossier-section">
          <h3>Ownership Verification (Zero-Leak Check)</h3>
          <p class="subtitle" style="margin-bottom:10px;">
            Describe hidden marks, serial markings, or contents to prove ownership. The finder's secret notes stay strictly on the server.
          </p>
          <form id="claimForm" style="margin-bottom:14px;">
            <div class="field-row">
              <div class="field">
                <label for="claimantName">Your Name</label>
                <input type="text" id="claimantName" placeholder="Your name or handle" required />
              </div>
              <div class="field">
                <label for="proofStatement">Secret Marks / Contents Proof</label>
                <input type="text" id="proofStatement" placeholder="Describe hidden marks or items inside..." required />
              </div>
            </div>
            <button type="submit" id="submitClaimBtn" class="btn-primary">Verify Ownership with AI Detective</button>
            <div id="claimResult" class="form-message hidden" style="margin-top:10px;"></div>
          </form>
          <div id="claimsList">${renderClaimsSection(claims)}</div>
        </div>
      `
          : ''
      }
    `;

    bindDossierActions(item, myToken);
  } catch (err) {
    els.dossierContent.innerHTML = `<p class="form-message error">${escapeHtml(err.message)}</p>`;
  }
}

function bindDossierActions(item, myToken) {
  document.querySelectorAll('.jump-case-btn').forEach((btn) => {
    btn.addEventListener('click', () => openDossier(btn.dataset.id));
  });

  const runMatchBtn = document.getElementById('runMatchBtn');
  if (runMatchBtn) {
    runMatchBtn.addEventListener('click', async () => {
      runMatchBtn.disabled = true;
      runMatchBtn.textContent = 'Investigating...';
      try {
        const res = await api.runInvestigation(item.id);
        document.getElementById('matchesList').innerHTML = renderMatchesSection(res.matches);
        document.querySelectorAll('.jump-case-btn').forEach((btn) => {
          btn.addEventListener('click', () => openDossier(btn.dataset.id));
        });
        await refreshBoard();
      } catch (err) {
        alert(err.message);
      } finally {
        runMatchBtn.disabled = false;
        runMatchBtn.textContent = 'Run AI Matchmaker';
      }
    });
  }

  const toggleStatusBtn = document.getElementById('toggleStatusBtn');
  if (toggleStatusBtn && myToken) {
    toggleStatusBtn.addEventListener('click', async () => {
      const nextStatus = item.status === 'open' ? 'resolved' : 'open';
      toggleStatusBtn.disabled = true;
      try {
        await api.updateItemStatus(item.id, nextStatus, myToken);
        await refreshBoard();
        await openDossier(item.id);
      } catch (err) {
        alert(err.message);
        toggleStatusBtn.disabled = false;
      }
    });
  }

  const claimForm = document.getElementById('claimForm');
  if (claimForm) {
    claimForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const claimantName = document.getElementById('claimantName').value.trim();
      const proofStatement = document.getElementById('proofStatement').value.trim();
      const submitClaimBtn = document.getElementById('submitClaimBtn');
      const claimResult = document.getElementById('claimResult');

      submitClaimBtn.disabled = true;
      submitClaimBtn.textContent = 'Verifying...';
      claimResult.classList.add('hidden');

      try {
        const { claim } = await api.submitClaim(item.id, { claimantName, proofStatement });
        claimResult.textContent = `Verdict: ${claim.verdict.toUpperCase()} (${claim.confidence}%) — ${claim.feedback}`;
        claimResult.className = `form-message ${claim.verdict === 'verified' ? 'success' : 'error'}`;
        claimResult.classList.remove('hidden');
        document.getElementById('proofStatement').value = '';
        const { claims } = await api.fetchClaims(item.id);
        document.getElementById('claimsList').innerHTML = renderClaimsSection(claims);
      } catch (err) {
        claimResult.textContent = err.message;
        claimResult.className = 'form-message error';
        claimResult.classList.remove('hidden');
      } finally {
        submitClaimBtn.disabled = false;
        submitClaimBtn.textContent = 'Verify Ownership with AI Detective';
      }
    });
  }
}

function closeDossier() {
  state.activeItemId = null;
  els.dossierModal.classList.add('hidden');
}

function bindEvents() {
  els.typeButtons.forEach((btn) => {
    btn.addEventListener('click', () => setReportType(btn.dataset.type));
  });

  els.itemImage.addEventListener('change', () => {
    const file = els.itemImage.files?.[0];
    if (!file) {
      clearImageSelection();
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      els.imagePreview.src = reader.result;
      els.imagePreviewWrap.classList.remove('hidden');
      els.uploadPlaceholder.classList.add('hidden');
    };
    reader.readAsDataURL(file);
  });

  els.clearImageBtn.addEventListener('click', clearImageSelection);

  els.reportForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideFormMessage();

    const formData = new FormData(els.reportForm);
    els.submitReportBtn.disabled = true;
    els.submitReportBtn.textContent = 'Analyzing & Filing Case...';

    try {
      const result = await api.createItem(formData);
      saveReporterToken(result.item.id, result.reporterToken);
      els.reportForm.reset();
      setReportType('lost');
      setDefaultDateTime();
      clearImageSelection();
      showFormMessage(
        `Case filed! AI Detective found ${result.matches.length} initial lead(s).`,
        'success'
      );
      await refreshBoard();
    } catch (err) {
      showFormMessage(err.message, 'error');
    } finally {
      els.submitReportBtn.disabled = false;
      els.submitReportBtn.textContent = 'Submit Case Report';
    }
  });

  els.filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      els.filterButtons.forEach((b) => b.classList.toggle('active', b === btn));
      refreshBoard();
    });
  });

  let searchTimer = null;
  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = els.searchInput.value;
      refreshBoard();
    }, 220);
  });

  els.closeModalBtn.addEventListener('click', closeDossier);
  els.modalBackdrop.addEventListener('click', closeDossier);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.dossierModal.classList.contains('hidden')) {
      closeDossier();
    }
  });
}

setDefaultDateTime();
bindEvents();
refreshBoard();
