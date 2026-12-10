import * as api from './api.js';
import { getLanguage, loadLanguage, t } from './i18n.js';
import { attachVoiceButton, isVoiceSupported } from './voice.js';
import { initNightCityBackground } from './nightCityBg.js';
import { createVictoryGameController } from './victoryGame.js';
import { hydrateSvgIcons, iconSvg } from './icons.js';

const TOKEN_STORAGE_KEY = 'lfd_reporter_tokens';
const CLAIM_TOKEN_STORAGE_KEY = 'lfd_claim_tokens';
const DRAFT_STORAGE_KEY = 'lfd_report_draft';
const VALID_ROUTES = new Set(['home', 'report', 'cases', 'my-cases', 'notifications', 'activity', 'safety']);

const state = {
  route: 'home',
  filter: 'all',
  search: '',
  agentFilter: 'all',
  wizardStep: 1,
  items: [],
  notifications: [],
  activities: [],
  activeItemId: null,
  activeChallenges: {},
  unlockedVictoryItems: new Set(),
  skippedVictoryItems: new Set(),
  pendingImageFile: null,
  mobileMenuOpen: false,
};

let victoryGame = null;

const els = {
  statLost: document.getElementById('statLost'),
  statFound: document.getElementById('statFound'),
  statResolved: document.getElementById('statResolved'),
  languageSwitcher: document.getElementById('languageSwitcher'),
  notifBellBtn: document.getElementById('notifBellBtn'),
  notifUnreadBadge: document.getElementById('notifUnreadBadge'),
  notifNavCount: document.getElementById('notifNavCount'),
  notifMobileCount: document.getElementById('notifMobileCount'),
  aiStatusBadge: document.getElementById('aiStatusBadge'),
  mobileMenuBtn: document.getElementById('mobileMenuBtn'),
  mobileMenuIcon: document.getElementById('mobileMenuIcon'),
  mobileNavDrawer: document.getElementById('mobileNavDrawer'),
  navLinks: document.querySelectorAll('[data-route]'),
  pageViews: document.querySelectorAll('.page-view'),
  toastBanner: document.getElementById('toastBanner'),
  heroLostBtn: document.getElementById('heroLostBtn'),
  heroFoundBtn: document.getElementById('heroFoundBtn'),
  wizardStepCounter: document.getElementById('wizardStepCounter'),
  wizardPercent: document.getElementById('wizardPercent'),
  wizardProgressBar: document.getElementById('wizardProgressBar'),
  wizardProgressFill: document.getElementById('wizardProgressFill'),
  wizardStepPills: document.querySelectorAll('.wizard-step-pill'),
  wizardPanes: document.querySelectorAll('.wizard-pane'),
  draftBanner: document.getElementById('draftBanner'),
  discardDraftBtn: document.getElementById('discardDraftBtn'),
  reportForm: document.getElementById('reportForm'),
  reportScanner: document.getElementById('reportScanner'),
  typeButtons: document.querySelectorAll('.toggle-btn'),
  itemType: document.getElementById('itemType'),
  privacyProtectedInput: document.getElementById('privacyProtectedInput'),
  uploadBox: document.getElementById('uploadBox'),
  itemImage: document.getElementById('itemImage'),
  uploadPlaceholder: document.getElementById('uploadPlaceholder'),
  imagePreviewWrap: document.getElementById('imagePreviewWrap'),
  imagePreview: document.getElementById('imagePreview'),
  clearImageBtn: document.getElementById('clearImageBtn'),
  description: document.getElementById('description'),
  location: document.getElementById('location'),
  eventTime: document.getElementById('eventTime'),
  reporterName: document.getElementById('reporterName'),
  contactDetails: document.getElementById('contactDetails'),
  privateDetailsGroup: document.getElementById('privateDetailsGroup'),
  privateDetails: document.getElementById('privateDetails'),
  descMicBtn: document.getElementById('descMicBtn'),
  locMicBtn: document.getElementById('locMicBtn'),
  voiceSupportNote: document.getElementById('voiceSupportNote'),
  formMessage: document.getElementById('formMessage'),
  submitReportBtn: document.getElementById('submitReportBtn'),
  retrySubmitBtn: document.getElementById('retrySubmitBtn'),
  filterButtons: document.querySelectorAll('.filter-btn'),
  searchInput: document.getElementById('searchInput'),
  casesStateBox: document.getElementById('casesStateBox'),
  casesGrid: document.getElementById('casesGrid'),
  myCasesStateBox: document.getElementById('myCasesStateBox'),
  myCasesGrid: document.getElementById('myCasesGrid'),
  clearMyCasesBtn: document.getElementById('clearMyCasesBtn'),
  clearConfirmBox: document.getElementById('clearConfirmBox'),
  confirmClearDeviceBtn: document.getElementById('confirmClearDeviceBtn'),
  cancelClearDeviceBtn: document.getElementById('cancelClearDeviceBtn'),
  markAllReadBtn: document.getElementById('markAllReadBtn'),
  notificationsStateBox: document.getElementById('notificationsStateBox'),
  notificationsList: document.getElementById('notificationsList'),
  agentFilterSelect: document.getElementById('agentFilterSelect'),
  activityStateBox: document.getElementById('activityStateBox'),
  activityList: document.getElementById('activityList'),
  confettiLayer: document.getElementById('confettiLayer'),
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
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString();
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isCaseSolved(item) {
  return item.status === 'returned' || item.status === 'resolved';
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

function getStoredClaimTokens() {
  try {
    return JSON.parse(localStorage.getItem(CLAIM_TOKEN_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveClaimToken(claimId, token) {
  if (!token) return;
  const tokens = getStoredClaimTokens();
  tokens[claimId] = token;
  localStorage.setItem(CLAIM_TOKEN_STORAGE_KEY, JSON.stringify(tokens));
}

function saveDraft() {
  const draft = {
    type: els.itemType.value,
    privacyProtected: Boolean(els.privacyProtectedInput?.checked),
    description: els.description.value,
    location: els.location.value,
    eventTime: els.eventTime.value,
    reporterName: els.reporterName.value,
    contactDetails: els.contactDetails ? els.contactDetails.value : '',
    privateDetails: els.privateDetails.value,
  };
  const hasContent = Boolean(
    draft.description.trim() ||
    draft.location.trim() ||
    draft.contactDetails.trim() ||
    draft.privateDetails.trim()
  );
  if (hasContent) {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } else {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  }
}

function restoreDraftIfPresent() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return;
    const draft = JSON.parse(raw);
    if (draft.type === 'found' || draft.type === 'lost') setReportType(draft.type);
    if (els.privacyProtectedInput) els.privacyProtectedInput.checked = Boolean(draft.privacyProtected);
    if (draft.description) els.description.value = draft.description;
    if (draft.location) els.location.value = draft.location;
    if (draft.eventTime) els.eventTime.value = draft.eventTime;
    if (draft.reporterName) els.reporterName.value = draft.reporterName;
    if (draft.contactDetails && els.contactDetails) els.contactDetails.value = draft.contactDetails;
    if (draft.privateDetails) els.privateDetails.value = draft.privateDetails;
    if (draft.description || draft.location || draft.contactDetails || draft.privateDetails) {
      els.draftBanner.classList.remove('hidden');
    }
  } catch {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  }
}

function clearDraft() {
  localStorage.removeItem(DRAFT_STORAGE_KEY);
  els.draftBanner.classList.add('hidden');
  els.retrySubmitBtn.classList.add('hidden');
  state.pendingImageFile = null;
}

function showToast(message) {
  if (!message) return;
  els.toastBanner.textContent = message;
  els.toastBanner.classList.remove('hidden');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    els.toastBanner.classList.add('hidden');
  }, 6000);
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
    const active = btn.dataset.type === type;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const isFound = type === 'found';
  els.privateDetailsGroup.classList.toggle('hidden', !isFound);
  if (!isFound) {
    els.privateDetails.value = '';
  }
}

/* Hash Routing & Mobile Navigation */
function parseHashRoute() {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').split('?')[0].trim().toLowerCase();
  return VALID_ROUTES.has(raw) ? raw : 'home';
}

function setMobileMenu(open) {
  state.mobileMenuOpen = Boolean(open);
  els.mobileNavDrawer.classList.toggle('hidden', !state.mobileMenuOpen);
  els.mobileMenuBtn.setAttribute('aria-expanded', state.mobileMenuOpen ? 'true' : 'false');
  els.mobileMenuIcon.innerHTML = iconSvg(state.mobileMenuOpen ? 'close' : 'menu', 'icon icon--md');
}

function applyRoute(route, { scroll = true } = {}) {
  const target = VALID_ROUTES.has(route) ? route : 'home';
  state.route = target;

  els.pageViews.forEach((view) => {
    const isMatch = view.dataset.page === target;
    view.classList.toggle('hidden', !isMatch);
    view.classList.toggle('page-active', isMatch);
  });

  els.navLinks.forEach((link) => {
    const isMatch = link.dataset.route === target;
    link.classList.toggle('active', isMatch);
    if (isMatch) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  setMobileMenu(false);

  if (scroll) {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  if (target === 'cases' || target === 'my-cases' || target === 'notifications' || target === 'activity') {
    refreshAllPanels();
  }
}

function navigateTo(route) {
  const target = VALID_ROUTES.has(route) ? route : 'home';
  if (window.location.hash === `#/${target}`) {
    applyRoute(target);
  } else {
    window.location.hash = `#/${target}`;
  }
}

function goToWizardStep(step) {
  const nextStep = Math.max(1, Math.min(3, Number(step) || 1));
  if (nextStep === 3 && (!els.description.value.trim() || !els.location.value.trim() || !els.eventTime.value.trim())) {
    showFormMessage('Please fill in description, location, and date/time first.', 'error');
    goToWizardStep(2);
    return;
  }

  hideFormMessage();
  state.wizardStep = nextStep;
  const pct = nextStep === 1 ? 33 : nextStep === 2 ? 67 : 100;

  els.wizardStepCounter.textContent = t('wizardStepOf', { step: nextStep });
  els.wizardPercent.textContent = `${pct}%`;
  els.wizardProgressBar.setAttribute('aria-valuenow', String(nextStep));
  els.wizardProgressFill.style.width = `${pct}%`;

  els.wizardStepPills.forEach((pill) => {
    const s = Number(pill.dataset.step);
    const active = s === nextStep;
    pill.classList.toggle('active', active);
    pill.classList.toggle('done', s < nextStep);
    pill.setAttribute('aria-selected', active ? 'true' : 'false');
    if (active) {
      pill.setAttribute('aria-current', 'step');
    } else {
      pill.removeAttribute('aria-current');
    }
  });

  els.wizardPanes.forEach((pane) => {
    pane.classList.toggle('hidden', Number(pane.dataset.stepPane) !== nextStep);
  });
}

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

function previewSelectedFile(file) {
  if (!file) {
    clearImageSelection();
    return;
  }
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    clearImageSelection();
    showFormMessage('Only JPEG, PNG, WEBP, and GIF images are allowed.', 'error');
    return;
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    clearImageSelection();
    showFormMessage('Image size cannot exceed 5 MB.', 'error');
    return;
  }
  hideFormMessage();
  state.pendingImageFile = file;
  const reader = new FileReader();
  reader.onload = () => {
    els.imagePreview.src = reader.result;
    els.imagePreviewWrap.classList.remove('hidden');
    els.uploadPlaceholder.classList.add('hidden');
  };
  reader.readAsDataURL(file);
}

function clearImageSelection() {
  els.itemImage.value = '';
  state.pendingImageFile = null;
  els.imagePreview.removeAttribute('src');
  els.imagePreviewWrap.classList.add('hidden');
  els.uploadPlaceholder.classList.remove('hidden');
}

function launchConfetti() {
  if (prefersReducedMotion() || !els.confettiLayer) return;

  const colors = ['#2563EB', '#16A34A', '#F59E0B', '#60A5FA', '#0F172A'];
  els.confettiLayer.innerHTML = '';
  els.confettiLayer.classList.remove('hidden');

  for (let i = 0; i < 32; i += 1) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.backgroundColor = colors[i % colors.length];
    piece.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 160)}px`);
    piece.style.setProperty('--rot', `${Math.round(360 + Math.random() * 540)}deg`);
    piece.style.setProperty('--dur', `${(1.6 + Math.random() * 1.1).toFixed(2)}s`);
    piece.style.animationDelay = `${(Math.random() * 0.28).toFixed(2)}s`;
    els.confettiLayer.appendChild(piece);
  }

  clearTimeout(launchConfetti.timer);
  launchConfetti.timer = setTimeout(() => {
    els.confettiLayer.classList.add('hidden');
    els.confettiLayer.innerHTML = '';
  }, 3000);
}

/* Reusable Loading, Empty & Error States */
function renderStatePanel(container, { kind, icon, message, onRetry = null }) {
  if (!container) return;
  container.innerHTML = `
    <div class="state-panel ${kind === 'error' ? 'state-panel--error' : ''}">
      ${iconSvg(icon, 'icon icon--md')}
      <p style="margin:0;">${escapeHtml(message)}</p>
      ${onRetry ? `<button type="button" class="btn-secondary state-retry-btn">${escapeHtml(t('retryAction'))}</button>` : ''}
    </div>
  `;
  if (onRetry) {
    container.querySelector('.state-retry-btn')?.addEventListener('click', onRetry);
  }
}

async function refreshHealth() {
  try {
    const health = await api.fetchHealth();
    els.statLost.textContent = health.counts.lost;
    els.statFound.textContent = health.counts.found;
    els.statResolved.textContent = health.counts.resolved;
    const unread = health.counts.unreadNotifications || 0;
    els.notifUnreadBadge.textContent = unread;
    if (els.notifNavCount) els.notifNavCount.textContent = unread;
    if (els.notifMobileCount) els.notifMobileCount.textContent = unread;

    if (health.geminiConfigured) {
      els.aiStatusBadge.innerHTML = `${iconSvg('sparkles', 'icon icon--xs')} <span>${escapeHtml(t('aiReady'))}</span>`;
      els.aiStatusBadge.className = 'ai-badge ai-badge--ok inline-icon-text';
    } else {
      els.aiStatusBadge.innerHTML = `${iconSvg('search', 'icon icon--xs')} <span>${escapeHtml(t('aiFallback'))}</span>`;
      els.aiStatusBadge.className = 'ai-badge ai-badge--warn inline-icon-text';
    }
  } catch {
    els.aiStatusBadge.textContent = t('aiOffline');
    els.aiStatusBadge.className = 'ai-badge ai-badge--warn';
  }
}

function getDisplayDescription(item) {
  return item.localizedDescription || item.description;
}

function getDisplayLocation(item) {
  return item.localizedLocation || item.location;
}

function getDisplayTitle(item) {
  return item.localizedItemName || item.aiProfile?.itemName || getDisplayDescription(item).slice(0, 48);
}

function isSafeUploadUrl(url) {
  return typeof url === 'string' && /^\/uploads\/[a-zA-Z0-9._-]+$/.test(url);
}

function renderThumb(item, title) {
  if (item.sensitiveImageDetected || item.publicImageHidden) {
    return `<div class="case-thumb-sensitive">${iconSvg('shield', 'icon icon--sm')} <span>${escapeHtml(t('sensitiveImageHidden'))}</span></div>`;
  }
  if (isSafeUploadUrl(item.imageUrl)) {
    return `<img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(title)}" />`;
  }
  return `<div class="case-thumb-empty">${escapeHtml(t('noPhoto'))}</div>`;
}

function renderScannerHtml() {
  return `
    <div class="scanner-panel" role="status" aria-live="polite">
      <div class="radar-scope" aria-hidden="true">
        <div class="radar-ring radar-ring--1"></div>
        <div class="radar-ring radar-ring--2"></div>
        <div class="radar-sweep"></div>
        <span class="radar-blip radar-blip--a"></span>
        <span class="radar-blip radar-blip--b"></span>
        <span class="scanner-glass">${iconSvg('search', 'icon icon--sm')}</span>
      </div>
      <div class="scanner-copy">
        <strong>${escapeHtml(t('scanningClues'))}</strong>
        <div class="scanner-lines"><span></span><span></span><span></span></div>
      </div>
    </div>
  `;
}

function renderScoreRing(score) {
  const numericScore = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - numericScore / 100);
  const tierClass = numericScore >= 70 ? 'score-ring--high' : numericScore >= 45 ? '' : 'score-ring--low';
  const initialOffset = prefersReducedMotion() ? targetOffset : circumference;

  return `
    <div class="score-ring ${tierClass}" data-target-offset="${targetOffset.toFixed(2)}">
      <svg viewBox="0 0 58 58" aria-hidden="true">
        <circle class="score-ring-track" cx="29" cy="29" r="${radius}"></circle>
        <circle
          class="score-ring-fill"
          cx="29"
          cy="29"
          r="${radius}"
          stroke-dasharray="${circumference.toFixed(2)}"
          stroke-dashoffset="${initialOffset.toFixed(2)}"
        ></circle>
      </svg>
      <span class="score-ring-text">${escapeHtml(numericScore)}%</span>
    </div>
  `;
}

function animateScoreRings(container = document) {
  const rings = container.querySelectorAll('.score-ring');
  if (!rings.length || prefersReducedMotion()) return;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      rings.forEach((ring) => {
        const fill = ring.querySelector('.score-ring-fill');
        if (fill && ring.dataset.targetOffset) {
          fill.style.strokeDashoffset = ring.dataset.targetOffset;
        }
      });
    });
  });
}

function formatMyStatusLabel(statusKey) {
  const map = {
    open: 'myStatusOpen',
    matched: 'myStatusMatched',
    verification: 'myStatusVerification',
    recovered: 'myStatusRecovered',
  };
  return t(map[statusKey] || 'myStatusOpen');
}

function buildCaseCardHtml(item, { includeMyStatus = false } = {}) {
  const title = getDisplayTitle(item);
  const matchCount = Array.isArray(item.matches) ? item.matches.length : 0;
  const solved = isCaseSolved(item);
  const statusBadge = item.status === 'returned'
    ? `<span class="badge badge--returned">${escapeHtml(t('badgeReturned'))}</span>`
    : item.status === 'resolved'
      ? `<span class="badge badge--resolved">${escapeHtml(t('badgeResolved'))}</span>`
      : '';
  const myStatusBadge = includeMyStatus && item.myStatus
    ? `<span class="badge badge--status-${escapeHtml(item.myStatus)}">${escapeHtml(formatMyStatusLabel(item.myStatus))}</span>`
    : '';
  const shortCaseId = item.id.replace('item_', '').slice(0, 6).toUpperCase();
  const matchLabel = item.matchesHiddenUntilVerified
    ? escapeHtml(t('badgePrivacy'))
    : escapeHtml(t('leadsCount', { count: matchCount }));

  return `
    <article class="case-card ${item.isUrgent && item.status === 'open' ? 'case-card--urgent' : ''}">
      <div class="case-folder-tab">
        <span>FILE #${escapeHtml(shortCaseId)}</span>
        <span>${escapeHtml(item.type.toUpperCase())}</span>
      </div>
      ${solved ? `<div class="solved-stamp" aria-label="${escapeHtml(t('caseSolvedStamp'))}">${escapeHtml(t('caseSolvedStamp'))}</div>` : ''}
      <div class="case-thumb">${renderThumb(item, title)}</div>
      <div class="case-body">
        <div class="badge-row">
          ${myStatusBadge}
          ${item.privacyProtected ? `<span class="badge badge--privacy">${iconSvg('shield', 'icon icon--xs')} ${escapeHtml(t('badgePrivacy'))}</span>` : ''}
          ${item.isUrgent ? `<span class="badge badge--urgent">${escapeHtml(t('badgeUrgent'))}</span>` : ''}
          <span class="badge badge--${escapeHtml(item.type)}">${escapeHtml(t(item.type === 'lost' ? 'badgeLost' : 'badgeFound'))}</span>
          ${statusBadge}
          ${item.hasPrivateDetails ? `<span class="badge badge--secret">${iconSvg('lock', 'icon icon--xs')} ${escapeHtml(t('badgeSecret'))}</span>` : ''}
        </div>
        <h3 class="case-title">${escapeHtml(title)}</h3>
        <p class="case-desc case-desc-clamp">${escapeHtml(getDisplayDescription(item))}</p>
        <div class="case-meta">
          <span class="inline-icon-text">${iconSvg('pin', 'icon icon--xs')} <span>${escapeHtml(getDisplayLocation(item))}</span></span>
          <span class="inline-icon-text">${iconSvg('clock', 'icon icon--xs')} <span>${escapeHtml(item.privacyProtected ? item.eventDate : formatDateTime(item.eventTime))}</span></span>
        </div>
        <div class="case-footer">
          <span class="lead-count">${matchLabel}</span>
          <button type="button" class="btn-secondary open-dossier-btn" data-id="${escapeHtml(item.id)}">
            ${escapeHtml(t('inspectCase'))}
          </button>
        </div>
      </div>
    </article>
  `;
}

function bindOpenDossierButtons(container) {
  container?.querySelectorAll('.open-dossier-btn').forEach((btn) => {
    btn.addEventListener('click', () => openDossier(btn.dataset.id));
  });
}

function renderCases(items) {
  if (!items.length) {
    els.casesGrid.innerHTML = '';
    renderStatePanel(els.casesStateBox, {
      kind: 'empty',
      icon: 'clipboard',
      message: t('emptyCases'),
    });
    return;
  }

  els.casesStateBox.innerHTML = '';
  els.casesGrid.innerHTML = items.map((item) => buildCaseCardHtml(item)).join('');
  bindOpenDossierButtons(els.casesGrid);
}

function renderMyCases(items) {
  if (!els.myCasesGrid || !els.myCasesStateBox) return;

  const hasSavedTokens =
    Object.keys(getStoredTokens()).length > 0 || Object.keys(getStoredClaimTokens()).length > 0;
  if (els.clearMyCasesBtn) {
    els.clearMyCasesBtn.disabled = !hasSavedTokens;
  }

  if (!items.length) {
    els.myCasesGrid.innerHTML = '';
    renderStatePanel(els.myCasesStateBox, {
      kind: 'empty',
      icon: 'shield',
      message: t('myCasesEmpty'),
    });
    return;
  }

  els.myCasesStateBox.innerHTML = '';
  els.myCasesGrid.innerHTML = items
    .map((item) => buildCaseCardHtml(item, { includeMyStatus: true }))
    .join('');
  bindOpenDossierButtons(els.myCasesGrid);
}

function renderNotifications(notifications, unreadCount) {
  els.notifUnreadBadge.textContent = unreadCount;
  if (els.notifNavCount) els.notifNavCount.textContent = unreadCount;
  if (els.notifMobileCount) els.notifMobileCount.textContent = unreadCount;

  if (!notifications.length) {
    els.notificationsList.innerHTML = '';
    renderStatePanel(els.notificationsStateBox, {
      kind: 'empty',
      icon: 'bell',
      message: t('noNotifications'),
    });
    return;
  }

  els.notificationsStateBox.innerHTML = '';
  els.notificationsList.innerHTML = notifications
    .map((n) => `
      <div class="notif-card ${n.read ? '' : 'unread'}">
        <div class="match-head">
          <div class="badge-row">
            <span class="badge badge--agent-Notifier">Notifier</span>
            <strong>${escapeHtml(n.title)}</strong>
          </div>
          <span class="subtitle">${escapeHtml(formatDateTime(n.createdAt))}</span>
        </div>
        <p class="case-desc">${escapeHtml(n.message)}</p>
        ${
          n.handoverCode
            ? `<div class="handover-box">
                <div>
                  <span class="subtitle">${escapeHtml(t('handoverCodeLabel'))}</span>
                  <div class="handover-code">${escapeHtml(n.handoverCode)}</div>
                </div>
                <span class="badge ${n.handoverCodeUsed ? 'badge--resolved' : 'badge--found'}">
                  ${escapeHtml(n.handoverCodeUsed ? t('statusRedeemed') : t('statusActiveOneTime'))}
                </span>
              </div>`
            : ''
        }
        <div class="badge-row" style="margin-top:10px;">
          ${
            n.itemId
              ? `<button type="button" class="btn-secondary notif-open-case-btn" data-id="${escapeHtml(n.itemId)}">${escapeHtml(t('openCase'))}</button>`
              : ''
          }
          ${
            !n.read
              ? `<button type="button" class="btn-secondary notif-read-btn" data-id="${escapeHtml(n.id)}">${escapeHtml(t('markRead'))}</button>`
              : ''
          }
        </div>
      </div>
    `)
    .join('');

  document.querySelectorAll('.notif-open-case-btn').forEach((btn) => {
    btn.addEventListener('click', () => openDossier(btn.dataset.id));
  });

  document.querySelectorAll('.notif-read-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api.markNotificationRead(btn.dataset.id);
      await refreshAllPanels();
    });
  });
}

function renderTimelineSteps(activities, { showCaseButton = true } = {}) {
  return activities
    .map((entry, idx) => `
      <div class="timeline-step">
        <div class="match-head">
          <div class="badge-row">
            <span class="badge badge--agent-${escapeHtml(entry.agent)}">${escapeHtml(entry.agent)}</span>
            <strong>#${activities.length - idx} &bull; ${escapeHtml(entry.action)}</strong>
          </div>
          <span class="subtitle">${escapeHtml(formatDateTime(entry.createdAt))}</span>
        </div>
        <p class="case-desc">${escapeHtml(entry.details)}</p>
        ${
          showCaseButton && entry.itemId
            ? `<div style="margin-top:8px;">
                <button type="button" class="btn-secondary activity-open-case-btn" data-id="${escapeHtml(entry.itemId)}">
                  ${escapeHtml(t('viewCase', { id: entry.itemId }))}
                </button>
              </div>`
            : ''
        }
      </div>
    `)
    .join('');
}

function renderActivities(activities) {
  if (!activities.length) {
    els.activityList.innerHTML = '';
    renderStatePanel(els.activityStateBox, {
      kind: 'empty',
      icon: 'activity',
      message: t('noActivity'),
    });
    return;
  }

  els.activityStateBox.innerHTML = '';
  els.activityList.innerHTML = renderTimelineSteps(activities, { showCaseButton: true });

  document.querySelectorAll('.activity-open-case-btn').forEach((btn) => {
    btn.addEventListener('click', () => openDossier(btn.dataset.id));
  });
}

async function refreshAllPanels() {
  renderStatePanel(els.casesStateBox, { kind: 'loading', icon: 'search', message: t('loadingCases') });
  renderStatePanel(els.myCasesStateBox, { kind: 'loading', icon: 'shield', message: t('loadingMyCases') });
  renderStatePanel(els.notificationsStateBox, { kind: 'loading', icon: 'bell', message: t('loadingNotifications') });
  renderStatePanel(els.activityStateBox, { kind: 'loading', icon: 'activity', message: t('loadingActivity') });

  try {
    const savedTokens = getStoredTokens();
    const hasTokens = Object.keys(savedTokens).length > 0;
    const [itemsRes, myCasesRes, notifRes, actRes] = await Promise.all([
      api.fetchItems({ type: state.filter, q: state.search, lang: getLanguage() }),
      hasTokens ? api.fetchMyCases({ tokens: savedTokens, lang: getLanguage() }) : Promise.resolve({ items: [] }),
      api.fetchNotifications(),
      api.fetchActivities(state.agentFilter),
      refreshHealth(),
    ]);

    state.items = itemsRes.items;
    state.notifications = notifRes.notifications;
    state.activities = actRes.activities;

    renderCases(itemsRes.items);
    renderMyCases(myCasesRes.items || []);
    renderNotifications(notifRes.notifications, notifRes.unreadCount);
    renderActivities(actRes.activities);
  } catch (err) {
    const errMsg = `${t('errorLoadTitle')} ${err.message}`;
    els.casesGrid.innerHTML = '';
    if (els.myCasesGrid) els.myCasesGrid.innerHTML = '';
    els.notificationsList.innerHTML = '';
    els.activityList.innerHTML = '';
    renderStatePanel(els.casesStateBox, { kind: 'error', icon: 'alert', message: errMsg, onRetry: refreshAllPanels });
    renderStatePanel(els.myCasesStateBox, { kind: 'error', icon: 'alert', message: errMsg, onRetry: refreshAllPanels });
    renderStatePanel(els.notificationsStateBox, { kind: 'error', icon: 'alert', message: errMsg, onRetry: refreshAllPanels });
    renderStatePanel(els.activityStateBox, { kind: 'error', icon: 'alert', message: errMsg, onRetry: refreshAllPanels });
  }
}

function renderMatchesSection(matches) {
  if (!matches.length) {
    return `<p class="subtitle">${escapeHtml(t('noMatches'))}</p>`;
  }

  return matches
    .map((m) => {
      const candidate = m.candidate;
      const title = getDisplayTitle(candidate);
      const reasons = Array.isArray(m.reasons) && m.reasons.length ? m.reasons : [m.reasoning];
      const shortId = candidate.id.replace('item_', '').slice(0, 6).toUpperCase();

      return `
        <article class="match-card">
          <div class="case-folder-tab" style="margin:-13px -13px 12px; border-radius:11px 11px 0 0;">
            <span>MATCH FILE #${escapeHtml(shortId)}</span>
            <span class="score-pill">${escapeHtml(m.confidenceLabel)}</span>
          </div>
          <div class="match-file-grid">
            <div class="match-photo">${renderThumb(candidate, title)}</div>
            <div>
              <div class="match-head">
                <div class="match-score-row">
                  ${renderScoreRing(m.score)}
                  <div>
                    <strong>${escapeHtml(candidate.type.toUpperCase())}: ${escapeHtml(title)}</strong>
                    <div class="case-meta" style="margin-top:2px;">
                      <span class="inline-icon-text">${iconSvg('pin', 'icon icon--xs')} <span>${escapeHtml(getDisplayLocation(candidate))} &bull; ${escapeHtml(formatDateTime(candidate.eventTime))}</span></span>
                    </div>
                  </div>
                </div>
              </div>
              <ul class="reasons-list">
                ${reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
              </ul>
              <div style="margin-top:10px;">
                <button type="button" class="btn-secondary jump-case-btn" data-id="${escapeHtml(candidate.id)}">
                  ${escapeHtml(t('openMatchedCase'))}
                </button>
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderClaimsSection(claims) {
  const completed = claims.filter((c) => c.status === 'completed');
  if (!completed.length) {
    return `<p class="subtitle">${escapeHtml(t('noCompletedClaims'))}</p>`;
  }

  return completed
    .map(
      (c) => `
      <div class="claim-card">
        <div class="match-head">
          <strong>${escapeHtml(c.claimantName)}</strong>
          <strong class="verdict-${escapeHtml(c.verdict)}">${escapeHtml(c.verdict.toUpperCase())} (${escapeHtml(c.score ?? 0)}/100)</strong>
        </div>
        <p class="case-desc">${escapeHtml(c.feedback)}</p>
        ${
          Array.isArray(c.questionScores) && c.questionScores.length
            ? `<ul class="reasons-list">
                ${c.questionScores
                  .map(
                    (qs, idx) =>
                      `<li>Q${idx + 1} (${escapeHtml(qs.score)}/100): ${escapeHtml(qs.feedback)}</li>`
                  )
                  .join('')}
              </ul>`
            : ''
        }
        <div class="case-meta" style="margin-top:6px;">
          <span>Checked ${escapeHtml(formatDateTime(c.verifiedAt || c.createdAt))}${
            c.handoverCodeIssued
              ? ` &bull; Handover Code: ${c.handoverCodeUsed ? t('statusRedeemed') : t('statusActiveOneTime')}`
              : ''
          }</span>
        </div>
      </div>
    `
    )
    .join('');
}

function renderChallengeForm(item, challenge, attemptStats) {
  if (attemptStats?.locked && !challenge) {
    return `<p class="form-message error">${escapeHtml(t('attemptsStatus', { used: attemptStats.attemptsUsed, max: attemptStats.maxAttempts }))} — Locked. Please visit a Police Station or Campus Security Desk in person.</p>`;
  }

  if (!challenge) {
    return `
      <form id="startVerifyForm" style="margin-bottom:14px;">
        <div class="field-row">
          <div class="field">
            <label for="claimantName">${escapeHtml(t('yourName'))}</label>
            <input type="text" id="claimantName" placeholder="${escapeHtml(t('yourNamePlaceholder'))}" required />
          </div>
          <div class="field">
            <label for="claimantContact">${escapeHtml(t('privateContactLabel'))}</label>
            <input type="text" id="claimantContact" placeholder="${escapeHtml(t('privateContactPlaceholder'))}" />
          </div>
        </div>
        <button type="submit" id="startVerifyBtn" class="btn-primary">
          ${escapeHtml(t('startVerification'))}
        </button>
      </form>
    `;
  }

  return `
    <form id="answerVerifyForm" style="margin-bottom:14px;">
      <p class="subtitle" style="margin-bottom:10px;">
        ${escapeHtml(t('answerPrompt', { name: challenge.claimantName }))}
      </p>
      ${challenge.questions
        .map(
          (q, idx) => `
          <div class="field">
            <div class="label-with-mic">
              <label for="verifyAns${idx}">Q${idx + 1}: ${escapeHtml(q)}</label>
              <button type="button" class="voice-btn verify-mic-btn" data-target="verifyAns${idx}" title="${escapeHtml(t('voiceStart'))}"></button>
            </div>
            <input type="text" id="verifyAns${idx}" class="verify-answer-input" placeholder="${escapeHtml(t('answerPlaceholder'))}" required />
          </div>
        `
        )
        .join('')}
      <div class="field-row">
        <div class="field">
          <label for="proofFileInput">${escapeHtml(t('proofFileLabel'))}${item.privacyProtected ? ' *' : ''}</label>
          <input type="file" id="proofFileInput" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" />
        </div>
        <div class="field">
          <label for="proofNoteInput">${escapeHtml(t('proofNoteLabel'))}${item.privacyProtected ? ' *' : ''}</label>
          <input type="text" id="proofNoteInput" placeholder="${escapeHtml(t('proofNotePlaceholder'))}" />
        </div>
      </div>
      <button type="submit" id="submitAnswersBtn" class="btn-primary">
        ${escapeHtml(t('submitAnswers'))}
      </button>
    </form>
  `;
}

function renderInPersonDeskForm(pendingClaim) {
  if (!pendingClaim) return '';
  return `
    <form id="inPersonVerifyForm" class="in-person-box" data-claim-id="${escapeHtml(pendingClaim.id)}">
      <h4 style="margin:0 0 6px; color:var(--warning-text);">${escapeHtml(t('inPersonTitle'))}</h4>
      <p class="subtitle" style="margin:0 0 10px;">${escapeHtml(t('inPersonSubtitle'))}</p>
      <div class="field-row">
        <div class="field">
          <label for="deskTypeSelect">Desk</label>
          <select id="deskTypeSelect">
            <option value="police_station">${escapeHtml(t('deskPolice'))}</option>
            <option value="campus_security">${escapeHtml(t('deskCampus'))}</option>
          </select>
        </div>
        <div class="field">
          <label for="officerNameInput">${escapeHtml(t('officerNameLabel'))}</label>
          <input type="text" id="officerNameInput" placeholder="Officer / Guard name" required />
        </div>
      </div>
      <div class="field">
        <label class="checkbox-row" for="proofCheckedBox" style="margin-bottom:8px;">
          <input type="checkbox" id="proofCheckedBox" required />
          <span>${escapeHtml(t('proofCheckedLabel'))}</span>
        </label>
        <label class="checkbox-row" for="idCheckedBox">
          <input type="checkbox" id="idCheckedBox" required />
          <span>${escapeHtml(t('idCheckedLabel'))}</span>
        </label>
      </div>
      <button type="submit" id="completeInPersonBtn" class="btn-primary">
        ${escapeHtml(t('completeInPersonBtn'))}
      </button>
      <div id="inPersonResult" class="form-message hidden" style="margin-top:10px;"></div>
    </form>
  `;
}

function renderContactExchangeSection(item, claims, myToken, claimTokens) {
  const verifiedClaim = claims.find((c) => c.verdict === 'verified');
  if (!verifiedClaim) return '';

  const ownerToken = claimTokens[verifiedClaim.id] || '';
  const activeToken = myToken || ownerToken;
  const role = myToken ? 'finder' : ownerToken ? 'owner' : null;
  const myConsent = role === 'finder' ? verifiedClaim.finderConsent : role === 'owner' ? verifiedClaim.ownerConsent : false;

  return `
    <div id="contactExchangeBox" class="contact-exchange-box" data-claim-id="${escapeHtml(verifiedClaim.id)}" data-token="${escapeHtml(activeToken)}">
      <h4 class="inline-icon-text" style="margin:0 0 6px; color:var(--heading);">${iconSvg('lock', 'icon icon--sm')} <span>${escapeHtml(t('contactExchangeTitle'))}</span></h4>
      <div class="safety-tip-banner">${iconSvg('alert', 'icon icon--sm')} <span>${escapeHtml(t('safetyTipText'))}</span></div>
      <div class="badge-row" style="margin-bottom:10px;">
        <span class="badge ${verifiedClaim.finderConsent ? 'badge--found' : 'badge--resolved'}">
          ${escapeHtml(t('finderConsentLabel'))}: ${verifiedClaim.finderConsent ? 'YES' : 'WAIT'}
        </span>
        <span class="badge ${verifiedClaim.ownerConsent ? 'badge--found' : 'badge--resolved'}">
          ${escapeHtml(t('ownerConsentLabel'))}: ${verifiedClaim.ownerConsent ? 'YES' : 'WAIT'}
        </span>
      </div>
      ${
        !role
          ? `<p class="subtitle" style="margin:0;">${escapeHtml(t('contactLockedOther'))}</p>`
          : !myConsent
            ? `<form id="contactConsentForm">
                <div class="field">
                  <label for="consentContactInput">${escapeHtml(t('privateContactLabel'))}</label>
                  <input type="text" id="consentContactInput" placeholder="${escapeHtml(t('privateContactPlaceholder'))}" />
                </div>
                <button type="submit" id="agreeShareContactBtn" class="btn-primary">
                  ${escapeHtml(t('agreeShareContact'))}
                </button>
              </form>`
            : verifiedClaim.contactUnlocked
              ? `<div id="unlockedContactsArea"><p class="subtitle">Loading unlocked contacts...</p></div>`
              : `<p class="form-message warning" style="margin:0;">${escapeHtml(t('waitingOtherParty'))}</p>`
      }
      <div id="contactExchangeError" class="form-message hidden" style="margin-top:8px;"></div>
    </div>
  `;
}

async function openDossier(itemId) {
  state.activeItemId = itemId;
  els.dossierContent.innerHTML = '';
  renderStatePanel(els.dossierContent, { kind: 'loading', icon: 'search', message: t('loadingDossier') });
  els.dossierModal.classList.remove('hidden');
  els.closeModalBtn?.focus();

  try {
    const [{ item, matches }, { claims, attemptStats }, { activities }] = await Promise.all([
      api.fetchItemDetail(itemId, getLanguage()),
      api.fetchClaims(itemId),
      api.fetchActivities('all', itemId),
    ]);

    const tokens = getStoredTokens();
    const claimTokens = getStoredClaimTokens();
    const myToken = tokens[item.id];
    const clues = item.aiProfile?.publicClues || [];
    const colors = item.aiProfile?.colors || [];
    const activeChallenge = state.activeChallenges[item.id] || null;
    const pendingInPersonClaim = claims.find(
      (c) => c.verdict === 'pending_in_person' || c.inPersonStatus === 'pending_desk_check'
    );
    const hasVerifiedClaim = claims.some((c) => c.verdict === 'verified');
    const hasActiveHandover = claims.some((c) => c.handoverCodeIssued && !c.handoverCodeUsed);
    const hasRedeemedHandover = claims.some((c) => c.handoverCodeIssued && c.handoverCodeUsed);
    const showVictoryOffer =
      (state.unlockedVictoryItems.has(item.id) || hasRedeemedHandover) &&
      !state.skippedVictoryItems.has(item.id);
    const canMarkReturned = item.status !== 'returned' && (Boolean(myToken) || hasVerifiedClaim);
    const solved = isCaseSolved(item);
    const showTranslationNote =
      !item.privacyProtected && item.localizedDescription && item.localizedDescription !== item.description;

    els.dossierContent.innerHTML = `
      <div class="dossier-top">
        <div>
          ${
            item.sensitiveImageDetected || item.publicImageHidden
              ? `<div class="dossier-img case-thumb-sensitive">${iconSvg('shield', 'icon icon--md')} <span>${escapeHtml(t('sensitiveImageHidden'))}</span></div>`
              : isSafeUploadUrl(item.imageUrl)
                ? `<img class="dossier-img" src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(getDisplayTitle(item))}" />`
                : `<div class="dossier-img case-thumb-empty" style="display:grid;place-items:center;">${escapeHtml(t('noPhoto'))}</div>`
          }
        </div>
        <div>
          ${solved ? `<div class="solved-stamp solved-stamp--dossier">${escapeHtml(t('caseSolvedStamp'))}</div>` : ''}
          ${
            showVictoryOffer
              ? `<div id="victoryUnlockCard" class="victory-unlock-card">
                  <div>
                    <strong class="inline-icon-text" style="color:var(--success-text);">${iconSvg('trophy', 'icon icon--sm')} <span>${escapeHtml(t('victoryBannerTitle'))}</span></strong>
                    <p class="subtitle">${escapeHtml(t('victoryGameDesc'))}</p>
                  </div>
                  <div class="submit-actions">
                    <button type="button" id="playVictoryGameBtn" class="btn-primary" style="width:auto;">
                      ${escapeHtml(t('playVictoryGame'))}
                    </button>
                    <button type="button" id="skipVictoryGameBtn" class="btn-secondary">
                      ${escapeHtml(t('skipGame'))}
                    </button>
                  </div>
                </div>`
              : ''
          }
          <div class="badge-row" style="margin-bottom:8px;">
            ${item.privacyProtected ? `<span class="badge badge--privacy">${iconSvg('shield', 'icon icon--xs')} ${escapeHtml(t('badgePrivacy'))}</span>` : ''}
            ${item.isUrgent ? `<span class="badge badge--urgent">${escapeHtml(t('badgeUrgent'))}</span>` : ''}
            <span class="badge badge--${escapeHtml(item.type)}">${escapeHtml(t(item.type === 'lost' ? 'badgeLost' : 'badgeFound'))}</span>
            <span class="badge badge--${escapeHtml(item.status)}">${escapeHtml(item.status.toUpperCase())}</span>
            ${item.hasPrivateDetails ? `<span class="badge badge--secret">${iconSvg('lock', 'icon icon--xs')} ${escapeHtml(t('badgeSecret'))}</span>` : ''}
          </div>
          <h2 id="dossierTitle" style="margin:0 0 8px;">${escapeHtml(getDisplayTitle(item))}</h2>
          <p class="case-desc" style="margin:0 0 8px;">${escapeHtml(getDisplayDescription(item))}</p>
          ${
            showTranslationNote
              ? `<p class="subtitle" style="margin:0 0 10px;"><strong>${escapeHtml(t('originalTextLabel'))} (${escapeHtml(item.sourceLanguage || 'auto')}):</strong> ${escapeHtml(item.description)}</p>`
              : ''
          }
          <div class="case-meta">
            <span class="inline-icon-text">${iconSvg('pin', 'icon icon--xs')} <strong>${escapeHtml(t('locationField'))}:</strong> ${escapeHtml(getDisplayLocation(item))}</span>
            <span class="inline-icon-text">${iconSvg('clock', 'icon icon--xs')} <strong>${escapeHtml(t('timeField'))}:</strong> ${escapeHtml(item.privacyProtected ? item.eventDate : formatDateTime(item.eventTime))}</span>
            <span class="inline-icon-text">${iconSvg('user', 'icon icon--xs')} <strong>${escapeHtml(t('reportedByField'))}:</strong> ${escapeHtml(item.reporterName)}</span>
            <span class="inline-icon-text">${iconSvg('tag', 'icon icon--xs')} <strong>${escapeHtml(t('categoryBrandField'))}:</strong> ${escapeHtml(item.aiProfile?.category || 'Other')} / ${escapeHtml(item.aiProfile?.brandOrModel || 'Unknown')}</span>
          </div>
          <div class="clue-chips">
            ${colors.map((c) => `<span class="chip">Color: ${escapeHtml(c)}</span>`).join('')}
            ${clues.map((c) => `<span class="chip">${escapeHtml(c)}</span>`).join('')}
          </div>
          ${
            canMarkReturned
              ? `<form id="returnCaseForm" style="margin-top:14px; display:flex; flex-wrap:wrap; gap:8px;">
                  <input type="text" id="returnNoteInput" aria-label="${escapeHtml(t('returnNotePlaceholder'))}" style="flex:1;min-width:180px;" placeholder="${escapeHtml(t('returnNotePlaceholder'))}" />
                  <button type="submit" id="markReturnedBtn" class="btn-secondary">${escapeHtml(t('markAsReturned'))}</button>
                  <div id="returnCaseError" class="form-message hidden" style="flex-basis:100%; margin:0;"></div>
                </form>`
              : ''
          }
        </div>
      </div>

      <div class="dossier-section">
        <div class="dossier-section-head">
          <h3>${escapeHtml(t('matcherLeadsTitle'))}</h3>
          ${item.matchesHiddenUntilVerified ? '' : `<button type="button" id="runMatchBtn" class="btn-secondary">${escapeHtml(t('runMatcher'))}</button>`}
        </div>
        <div id="matchesList">
          ${
            item.matchesHiddenUntilVerified
              ? `<p class="form-message warning">${escapeHtml(t('matchesHiddenNotice'))}</p>`
              : renderMatchesSection(matches)
          }
        </div>
      </div>

      ${
        item.type === 'found'
          ? `
        <div class="dossier-section">
          <div class="dossier-section-head">
            <h3>${escapeHtml(t('verifierTitle'))}</h3>
            <span class="score-pill">${escapeHtml(t('attemptsStatus', { used: attemptStats?.attemptsUsed ?? 0, max: attemptStats?.maxAttempts ?? 3 }))}</span>
          </div>
          <p class="subtitle" style="margin-bottom:10px;">
            ${escapeHtml(t('verifierSubtitle'))}
          </p>
          <div id="verifyContainer">${
            solved
              ? `<p class="form-message success">${escapeHtml(t('caseSolvedStamp'))}</p>`
              : renderChallengeForm(item, activeChallenge, attemptStats)
          }</div>
          <div id="verifyResult" class="form-message hidden"></div>

          ${renderInPersonDeskForm(pendingInPersonClaim)}

          ${renderContactExchangeSection(item, claims, myToken, claimTokens)}

          ${
            hasActiveHandover
              ? `<form id="redeemForm" class="handover-box" style="margin-bottom:14px;">
                  <div style="flex:1;min-width:180px;">
                    <label for="handoverCodeInput" style="margin-bottom:4px;">${escapeHtml(t('redeemCodeTitle'))}</label>
                    <input type="text" id="handoverCodeInput" placeholder="e.g. HND-A1B2C3" required />
                  </div>
                  <button type="submit" id="redeemBtn" class="btn-secondary" style="margin-top:18px;">
                    ${escapeHtml(t('confirmHandover'))}
                  </button>
                </form>
                <div id="redeemResult" class="form-message hidden"></div>`
              : ''
          }

          <div id="claimsList">${renderClaimsSection(claims)}</div>
        </div>
      `
          : ''
      }

      <div class="dossier-section">
        <h3 style="margin-bottom:12px;">${escapeHtml(t('caseTimelineTitle'))}</h3>
        <div class="timeline">${activities.length ? renderTimelineSteps(activities, { showCaseButton: false }) : `<p class="subtitle">${escapeHtml(t('noActivity'))}</p>`}</div>
      </div>
    `;

    animateScoreRings(els.dossierContent);
    bindDossierActions(item, myToken, claimTokens);
  } catch (err) {
    renderStatePanel(els.dossierContent, {
      kind: 'error',
      icon: 'alert',
      message: `${t('errorLoadTitle')} ${err.message}`,
      onRetry: () => openDossier(itemId),
    });
  }
}

function bindDossierActions(item, myToken, claimTokens = {}) {
  document.querySelectorAll('.jump-case-btn').forEach((btn) => {
    btn.addEventListener('click', () => openDossier(btn.dataset.id));
  });

  document.querySelectorAll('.verify-mic-btn').forEach((btn) => {
    const targetEl = document.getElementById(btn.dataset.target);
    attachVoiceButton(btn, targetEl);
  });

  const playVictoryGameBtn = document.getElementById('playVictoryGameBtn');
  if (playVictoryGameBtn) {
    playVictoryGameBtn.addEventListener('click', () => {
      if (victoryGame) victoryGame.open();
    });
  }

  const skipVictoryGameBtn = document.getElementById('skipVictoryGameBtn');
  if (skipVictoryGameBtn) {
    skipVictoryGameBtn.addEventListener('click', () => {
      state.skippedVictoryItems.add(item.id);
      document.getElementById('victoryUnlockCard')?.remove();
    });
  }

  const runMatchBtn = document.getElementById('runMatchBtn');
  if (runMatchBtn) {
    runMatchBtn.addEventListener('click', async () => {
      runMatchBtn.disabled = true;
      runMatchBtn.textContent = t('runningMatcher');
      const matchesEl = document.getElementById('matchesList');
      matchesEl.innerHTML = renderScannerHtml();
      try {
        const res = await api.runInvestigation(item.id, getLanguage());
        matchesEl.innerHTML = renderMatchesSection(res.matches);
        animateScoreRings(matchesEl);
        document.querySelectorAll('.jump-case-btn').forEach((btn) => {
          btn.addEventListener('click', () => openDossier(btn.dataset.id));
        });
        if (res.notification) showToast(res.notification.message);
        await refreshAllPanels();
      } catch (err) {
        matchesEl.innerHTML = `<p class="form-message error">${escapeHtml(err.message)}</p>`;
      } finally {
        runMatchBtn.disabled = false;
        runMatchBtn.textContent = t('runMatcher');
      }
    });
  }

  const returnCaseForm = document.getElementById('returnCaseForm');
  if (returnCaseForm) {
    returnCaseForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('markReturnedBtn');
      const returnNote = document.getElementById('returnNoteInput').value.trim();
      btn.disabled = true;
      try {
        const res = await api.markItemReturned(item.id, { reporterToken: myToken || '', returnNote });
        launchConfetti();
        showToast(res.notification?.message || 'Case marked as returned and closed.');
        await refreshAllPanels();
        await openDossier(item.id);
      } catch (err) {
        const errEl = document.getElementById('returnCaseError');
        if (errEl) {
          errEl.textContent = err.message;
          errEl.className = 'form-message error';
          errEl.classList.remove('hidden');
        }
        btn.disabled = false;
      }
    });
  }

  const contactBox = document.getElementById('contactExchangeBox');
  const unlockedArea = document.getElementById('unlockedContactsArea');
  if (contactBox && unlockedArea && contactBox.dataset.token) {
    api
      .fetchUnlockedContacts(item.id, contactBox.dataset.claimId, contactBox.dataset.token)
      .then((data) => {
        if (!data.unlocked || !data.contacts) return;
        unlockedArea.innerHTML = `
          <div class="contact-unlocked-grid">
            <div class="contact-party-card">
              <strong style="display:block; color:var(--success-text);">Finder: ${escapeHtml(data.contacts.finderName)}</strong>
              <span class="case-desc">${escapeHtml(data.contacts.finderContact)}</span>
            </div>
            <div class="contact-party-card">
              <strong style="display:block; color:var(--success-text);">Owner: ${escapeHtml(data.contacts.ownerName)}</strong>
              <span class="case-desc">${escapeHtml(data.contacts.ownerContact)}</span>
            </div>
          </div>
        `;
      })
      .catch((err) => {
        unlockedArea.innerHTML = `<p class="form-message error">${escapeHtml(err.message)}</p>`;
      });
  }

  const contactConsentForm = document.getElementById('contactConsentForm');
  if (contactConsentForm && contactBox) {
    contactConsentForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('agreeShareContactBtn');
      const contactDetails = document.getElementById('consentContactInput')?.value.trim() || '';
      btn.disabled = true;
      try {
        const res = await api.agreeToShareContact(item.id, contactBox.dataset.claimId, {
          accessToken: contactBox.dataset.token,
          contactDetails,
        });
        if (res.notification) showToast(res.notification.message);
        await refreshAllPanels();
        await openDossier(item.id);
      } catch (err) {
        const errBox = document.getElementById('contactExchangeError');
        errBox.textContent = err.message;
        errBox.className = 'form-message error';
        errBox.classList.remove('hidden');
        btn.disabled = false;
      }
    });
  }

  const startVerifyForm = document.getElementById('startVerifyForm');
  if (startVerifyForm) {
    startVerifyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const claimantName = document.getElementById('claimantName').value.trim();
      const claimantContact = document.getElementById('claimantContact')?.value.trim() || '';
      const btn = document.getElementById('startVerifyBtn');
      btn.disabled = true;
      btn.textContent = t('generatingQuestions');
      try {
        const { claim, claimAccessToken } = await api.startVerification(item.id, claimantName, claimantContact);
        saveClaimToken(claim.id, claimAccessToken);
        state.activeChallenges[item.id] = claim;
        await refreshAllPanels();
        await openDossier(item.id);
      } catch (err) {
        const resBox = document.getElementById('verifyResult');
        resBox.textContent = err.message;
        resBox.className = 'form-message error';
        resBox.classList.remove('hidden');
        btn.disabled = false;
        btn.textContent = t('startVerification');
      }
    });
  }

  const answerVerifyForm = document.getElementById('answerVerifyForm');
  if (answerVerifyForm) {
    answerVerifyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const challenge = state.activeChallenges[item.id];
      const answers = [...document.querySelectorAll('.verify-answer-input')].map((el) => el.value.trim());
      const proofFile = document.getElementById('proofFileInput')?.files?.[0] || null;
      const proofNote = document.getElementById('proofNoteInput')?.value.trim() || '';
      const btn = document.getElementById('submitAnswersBtn');
      btn.disabled = true;
      btn.textContent = t('scoringAnswers');

      try {
        const res = await api.submitVerificationAnswers(item.id, challenge.id, {
          answers,
          proofNote,
          proofFile,
        });
        delete state.activeChallenges[item.id];
        await refreshAllPanels();
        await openDossier(item.id);

        const verifyResult = document.getElementById('verifyResult');
        if (verifyResult) {
          const codeText = res.handoverCode ? ` ${t('handoverCodeLabel')} ${res.handoverCode}` : '';
          verifyResult.textContent = `Score: ${res.claim.score}/100 (${res.claim.verdict.toUpperCase()}) — ${res.claim.feedback}${codeText}`;
          verifyResult.className = `form-message ${res.claim.verdict === 'verified' || res.claim.verdict === 'pending_in_person' ? 'success' : 'error'}`;
          verifyResult.classList.remove('hidden');
        }
        if (res.claim.verdict === 'verified') launchConfetti();
        if (res.notification) showToast(res.notification.message);
      } catch (err) {
        const verifyResult = document.getElementById('verifyResult');
        verifyResult.textContent = err.message;
        verifyResult.className = 'form-message error';
        verifyResult.classList.remove('hidden');
        btn.disabled = false;
        btn.textContent = t('submitAnswers');
      }
    });
  }

  const inPersonVerifyForm = document.getElementById('inPersonVerifyForm');
  if (inPersonVerifyForm) {
    inPersonVerifyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const claimId = inPersonVerifyForm.dataset.claimId;
      const deskType = document.getElementById('deskTypeSelect').value;
      const officerName = document.getElementById('officerNameInput').value.trim();
      const ownershipProofChecked = document.getElementById('proofCheckedBox').checked;
      const idVerified = document.getElementById('idCheckedBox').checked;
      const btn = document.getElementById('completeInPersonBtn');
      btn.disabled = true;

      try {
        const res = await api.completeInPersonVerification(item.id, claimId, {
          deskType,
          officerName,
          ownershipProofChecked,
          idVerified,
        });
        launchConfetti();
        showToast(res.notification.message);
        await refreshAllPanels();
        await openDossier(item.id);
      } catch (err) {
        const box = document.getElementById('inPersonResult');
        box.textContent = err.message;
        box.className = 'form-message error';
        box.classList.remove('hidden');
        btn.disabled = false;
      }
    });
  }

  const redeemForm = document.getElementById('redeemForm');
  if (redeemForm) {
    redeemForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = document.getElementById('handoverCodeInput').value.trim();
      const btn = document.getElementById('redeemBtn');
      btn.disabled = true;
      btn.textContent = t('redeeming');
      try {
        const res = await api.redeemHandoverCode(item.id, code);
        state.unlockedVictoryItems.add(item.id);
        state.skippedVictoryItems.delete(item.id);
        launchConfetti();
        showToast(res.notification.message);
        await refreshAllPanels();
        await openDossier(item.id);
      } catch (err) {
        const box = document.getElementById('redeemResult');
        box.textContent = err.message;
        box.className = 'form-message error';
        box.classList.remove('hidden');
        btn.disabled = false;
        btn.textContent = t('confirmHandover');
      }
    });
  }
}

function closeDossier() {
  state.activeItemId = null;
  els.dossierModal.classList.add('hidden');
}

async function submitReportForm() {
  hideFormMessage();
  if (!els.description.value.trim() || !els.location.value.trim() || !els.eventTime.value.trim()) {
    goToWizardStep(2);
    showFormMessage('Please provide description, location, and date/time.', 'error');
    return;
  }

  els.retrySubmitBtn.classList.add('hidden');
  els.reportScanner.classList.remove('hidden');

  const formData = new FormData(els.reportForm);
  formData.set('sourceLanguage', getLanguage());
  if (!els.itemImage.files?.length && state.pendingImageFile) {
    formData.set('image', state.pendingImageFile);
  }

  els.submitReportBtn.disabled = true;
  els.submitReportBtn.textContent = t('submittingReport');

  try {
    const result = await api.createItem(formData);
    saveReporterToken(result.item.id, result.reporterToken);
    clearDraft();
    els.reportForm.reset();
    setReportType('lost');
    setDefaultDateTime();
    clearImageSelection();
    goToWizardStep(1);

    if (result.item.sensitiveImageDetected) {
      const types = (result.item.sensitiveImageTypes || []).join(', ');
      showFormMessage(t('caseFiledSensitiveWarn', { types }), 'warning');
    } else {
      showFormMessage(t('caseFiledSuccess', { count: result.matches.length }), 'success');
    }
    if (result.notification) showToast(result.notification.message);
    await refreshAllPanels();
  } catch (err) {
    saveDraft();
    if (err.isRetryable || !navigator.onLine) {
      els.draftBanner.classList.remove('hidden');
      els.retrySubmitBtn.classList.remove('hidden');
      showFormMessage(t('draftSavedRetry'), 'error');
    } else {
      showFormMessage(err.message, 'error');
    }
  } finally {
    els.reportScanner.classList.add('hidden');
    els.submitReportBtn.disabled = false;
    els.submitReportBtn.textContent = t('submitReport');
  }
}

function bindDragAndDrop() {
  const box = els.uploadBox;
  if (!box) return;

  ['dragenter', 'dragover'].forEach((evtName) => {
    box.addEventListener(evtName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      box.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evtName) => {
    box.addEventListener(evtName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      box.classList.remove('drag-over');
    });
  });

  box.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) previewSelectedFile(file);
  });
}

function bindEvents() {
  window.addEventListener('hashchange', () => {
    applyRoute(parseHashRoute());
  });

  els.mobileMenuBtn.addEventListener('click', () => {
    setMobileMenu(!state.mobileMenuOpen);
  });

  els.notifBellBtn.addEventListener('click', () => navigateTo('notifications'));

  els.languageSwitcher.addEventListener('change', async () => {
    await loadLanguage(els.languageSwitcher.value);
    goToWizardStep(state.wizardStep);
    await refreshAllPanels();
    if (state.activeItemId) {
      await openDossier(state.activeItemId);
    }
  });

  const startFromHero = (type) => {
    setReportType(type);
    goToWizardStep(1);
    saveDraft();
    navigateTo('report');
  };

  els.heroLostBtn.addEventListener('click', () => startFromHero('lost'));
  els.heroFoundBtn.addEventListener('click', () => startFromHero('found'));

  els.wizardStepPills.forEach((pill) => {
    pill.addEventListener('click', () => goToWizardStep(Number(pill.dataset.step)));
  });

  document.querySelectorAll('.wizard-next-btn').forEach((btn) => {
    btn.addEventListener('click', () => goToWizardStep(Number(btn.dataset.next)));
  });

  document.querySelectorAll('.wizard-prev-btn').forEach((btn) => {
    btn.addEventListener('click', () => goToWizardStep(Number(btn.dataset.prev)));
  });

  els.typeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setReportType(btn.dataset.type);
      saveDraft();
    });
  });

  ['description', 'location', 'eventTime', 'reporterName', 'contactDetails', 'privateDetails'].forEach((id) => {
    if (els[id]) els[id].addEventListener('input', saveDraft);
  });

  if (els.privacyProtectedInput) {
    els.privacyProtectedInput.addEventListener('change', saveDraft);
  }

  els.discardDraftBtn.addEventListener('click', () => {
    clearDraft();
    els.reportForm.reset();
    setReportType('lost');
    setDefaultDateTime();
    clearImageSelection();
    goToWizardStep(1);
    hideFormMessage();
  });

  els.markAllReadBtn.addEventListener('click', async () => {
    await api.markAllNotificationsRead();
    await refreshAllPanels();
  });

  if (els.clearMyCasesBtn && els.clearConfirmBox) {
    els.clearMyCasesBtn.addEventListener('click', () => {
      els.clearConfirmBox.classList.remove('hidden');
      els.confirmClearDeviceBtn?.focus();
    });
  }

  if (els.cancelClearDeviceBtn && els.clearConfirmBox) {
    els.cancelClearDeviceBtn.addEventListener('click', () => {
      els.clearConfirmBox.classList.add('hidden');
      els.clearMyCasesBtn?.focus();
    });
  }

  if (els.confirmClearDeviceBtn && els.clearConfirmBox) {
    els.confirmClearDeviceBtn.addEventListener('click', async () => {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      localStorage.removeItem(CLAIM_TOKEN_STORAGE_KEY);
      els.clearConfirmBox.classList.add('hidden');
      showToast(t('clearedDeviceToast'));
      await refreshAllPanels();
      if (state.activeItemId) {
        await openDossier(state.activeItemId);
      }
    });
  }

  els.agentFilterSelect.addEventListener('change', async () => {
    state.agentFilter = els.agentFilterSelect.value;
    const { activities } = await api.fetchActivities(state.agentFilter);
    renderActivities(activities);
  });

  els.itemImage.addEventListener('change', () => {
    previewSelectedFile(els.itemImage.files?.[0]);
  });

  els.clearImageBtn.addEventListener('click', clearImageSelection);
  bindDragAndDrop();

  els.reportForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitReportForm();
  });

  els.retrySubmitBtn.addEventListener('click', submitReportForm);

  window.addEventListener('online', () => {
    if (!els.retrySubmitBtn.classList.contains('hidden')) {
      showToast(t('draftRestored'));
    }
  });

  els.filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      els.filterButtons.forEach((b) => {
        const isCurrent = b === btn;
        b.classList.toggle('active', isCurrent);
        b.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
      });
      refreshAllPanels();
    });
  });

  let searchTimer = null;
  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = els.searchInput.value;
      refreshAllPanels();
    }, 220);
  });

  els.closeModalBtn.addEventListener('click', closeDossier);
  els.modalBackdrop.addEventListener('click', closeDossier);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.mobileMenuOpen) {
        setMobileMenu(false);
        els.mobileMenuBtn?.focus();
      } else if (!els.dossierModal.classList.contains('hidden')) {
        closeDossier();
      }
    }
  });
}

async function init() {
  hydrateSvgIcons();
  const activeLang = await loadLanguage(getLanguage());
  els.languageSwitcher.value = activeLang;

  setDefaultDateTime();
  restoreDraftIfPresent();
  goToWizardStep(1);
  bindEvents();
  initNightCityBackground();
  victoryGame = createVictoryGameController();

  attachVoiceButton(els.descMicBtn, els.description);
  attachVoiceButton(els.locMicBtn, els.location);
  if (!isVoiceSupported()) {
    els.voiceSupportNote.textContent = t('voiceUnsupported');
    els.voiceSupportNote.classList.remove('hidden');
  }

  if (!window.location.hash) {
    window.history.replaceState(null, '', '#/home');
  }
  applyRoute(parseHashRoute(), { scroll: false });
  await refreshAllPanels();
}

init();
