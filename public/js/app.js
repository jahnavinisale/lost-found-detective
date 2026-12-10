import * as api from './api.js';
import { getLanguage, loadLanguage, t } from './i18n.js';
import { attachVoiceButton, isVoiceSupported } from './voice.js';
import { initNightCityBackground } from './nightCityBg.js';
import { createVictoryGameController } from './victoryGame.js';
import { hydrateSvgIcons, iconSvg } from './icons.js';
import {
  clearDraftFromStorage,
  clearStoredDeviceTokens,
  getStoredClaimTokens,
  getStoredTokens,
  loadDraftFromStorage,
  saveClaimToken,
  saveDraftToStorage,
  saveReporterToken,
} from './storage.js';
import {
  escapeHtml,
  formatDateTime,
  isCaseSolved,
  isSafeUploadUrl,
  launchConfetti,
  prefersReducedMotion,
  renderStatePanel,
} from './domUtils.js';
import {
  animateScoreRings,
  buildCaseCardHtml,
  getDisplayDescription,
  getDisplayLocation,
  getDisplayTitle,
  renderChallengeForm,
  renderClaimsSection,
  renderContactExchangeSection,
  renderInPersonDeskForm,
  renderMatchesSection,
  renderScannerHtml,
  renderTimelineSteps,
} from './dossierViews.js';

const VALID_ROUTES = new Set(['home', 'report', 'cases', 'my-cases', 'notifications', 'activity', 'safety']);
const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const TOAST_DURATION_MS = 6000;
const SEARCH_DEBOUNCE_MS = 220;
const WIZARD_STEP_PERCENTS = { 1: 33, 2: 67, 3: 100 };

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

function saveDraft() {
  saveDraftToStorage({
    type: els.itemType.value,
    privacyProtected: Boolean(els.privacyProtectedInput?.checked),
    description: els.description.value,
    location: els.location.value,
    eventTime: els.eventTime.value,
    reporterName: els.reporterName.value,
    contactDetails: els.contactDetails ? els.contactDetails.value : '',
    privateDetails: els.privateDetails.value,
  });
}

function restoreDraftIfPresent() {
  const draft = loadDraftFromStorage();
  if (!draft) return;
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
}

function clearDraft() {
  clearDraftFromStorage();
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
  }, TOAST_DURATION_MS);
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
  const pct = WIZARD_STEP_PERCENTS[nextStep] || 33;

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

function setNotificationBadges(unreadCount) {
  els.notifUnreadBadge.textContent = unreadCount;
  if (els.notifNavCount) els.notifNavCount.textContent = unreadCount;
  if (els.notifMobileCount) els.notifMobileCount.textContent = unreadCount;
}

async function refreshHealth() {
  try {
    const health = await api.fetchHealth();
    els.statLost.textContent = health.counts.lost;
    els.statFound.textContent = health.counts.found;
    els.statResolved.textContent = health.counts.resolved;
    setNotificationBadges(health.counts.unreadNotifications || 0);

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

function bindOpenDossierButtons(container) {
  container?.querySelectorAll('.open-dossier-btn').forEach((btn) => {
    btn.addEventListener('click', () => openDossier(btn.dataset.id));
  });
}

function renderCases(items) {
  if (!items.length) {
    els.casesGrid.innerHTML = '';
    renderStatePanel(els.casesStateBox, { kind: 'empty', icon: 'clipboard', message: t('emptyCases') });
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
    renderStatePanel(els.myCasesStateBox, { kind: 'empty', icon: 'shield', message: t('myCasesEmpty') });
    return;
  }
  els.myCasesStateBox.innerHTML = '';
  els.myCasesGrid.innerHTML = items.map((item) => buildCaseCardHtml(item, { includeMyStatus: true })).join('');
  bindOpenDossierButtons(els.myCasesGrid);
}

function renderNotifications(notifications, unreadCount) {
  setNotificationBadges(unreadCount);

  if (!notifications.length) {
    els.notificationsList.innerHTML = '';
    renderStatePanel(els.notificationsStateBox, { kind: 'empty', icon: 'bell', message: t('noNotifications') });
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
          ${n.itemId ? `<button type="button" class="btn-secondary notif-open-case-btn" data-id="${escapeHtml(n.itemId)}">${escapeHtml(t('openCase'))}</button>` : ''}
          ${!n.read ? `<button type="button" class="btn-secondary notif-read-btn" data-id="${escapeHtml(n.id)}">${escapeHtml(t('markRead'))}</button>` : ''}
        </div>
      </div>
    `)
    .join('');

  els.notificationsList.querySelectorAll('.notif-open-case-btn').forEach((btn) => {
    btn.addEventListener('click', () => openDossier(btn.dataset.id));
  });
  els.notificationsList.querySelectorAll('.notif-read-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api.markNotificationRead(btn.dataset.id);
      await refreshAllPanels();
    });
  });
}

function renderActivities(activities) {
  if (!activities.length) {
    els.activityList.innerHTML = '';
    renderStatePanel(els.activityStateBox, { kind: 'empty', icon: 'activity', message: t('noActivity') });
    return;
  }

  els.activityStateBox.innerHTML = '';
  els.activityList.innerHTML = renderTimelineSteps(activities, { showCaseButton: true });
  els.activityList.querySelectorAll('.activity-open-case-btn').forEach((btn) => {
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

function showInlineFormError(elId, message) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = message;
  el.className = 'form-message error';
  el.classList.remove('hidden');
}

function bindMatchAction(item) {
  const runMatchBtn = document.getElementById('runMatchBtn');
  if (!runMatchBtn) return;

  runMatchBtn.addEventListener('click', async () => {
    runMatchBtn.disabled = true;
    runMatchBtn.textContent = t('runningMatcher');
    const matchesEl = document.getElementById('matchesList');
    matchesEl.innerHTML = renderScannerHtml();
    try {
      const res = await api.runInvestigation(item.id, getLanguage());
      matchesEl.innerHTML = renderMatchesSection(res.matches);
      animateScoreRings(matchesEl);
      matchesEl.querySelectorAll('.jump-case-btn').forEach((btn) => {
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

function bindReturnAction(item, myToken) {
  const returnCaseForm = document.getElementById('returnCaseForm');
  if (!returnCaseForm) return;

  returnCaseForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('markReturnedBtn');
    const returnNote = document.getElementById('returnNoteInput').value.trim();
    btn.disabled = true;
    try {
      const res = await api.markItemReturned(item.id, { reporterToken: myToken || '', returnNote });
      launchConfetti(els.confettiLayer);
      showToast(res.notification?.message || 'Case marked as returned and closed.');
      await refreshAllPanels();
      await openDossier(item.id);
    } catch (err) {
      showInlineFormError('returnCaseError', err.message);
      btn.disabled = false;
    }
  });
}

function bindContactExchange(item) {
  const contactBox = document.getElementById('contactExchangeBox');
  if (!contactBox) return;

  const unlockedArea = document.getElementById('unlockedContactsArea');
  if (unlockedArea && contactBox.dataset.token) {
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
  if (contactConsentForm) {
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
        showInlineFormError('contactExchangeError', err.message);
        btn.disabled = false;
      }
    });
  }
}

function bindVerifyForms(item) {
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
        showInlineFormError('verifyResult', err.message);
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
        const res = await api.submitVerificationAnswers(item.id, challenge.id, { answers, proofNote, proofFile });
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
        if (res.claim.verdict === 'verified') launchConfetti(els.confettiLayer);
        if (res.notification) showToast(res.notification.message);
      } catch (err) {
        showInlineFormError('verifyResult', err.message);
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
        launchConfetti(els.confettiLayer);
        showToast(res.notification.message);
        await refreshAllPanels();
        await openDossier(item.id);
      } catch (err) {
        showInlineFormError('inPersonResult', err.message);
        btn.disabled = false;
      }
    });
  }
}

function bindHandoverForm(item) {
  const redeemForm = document.getElementById('redeemForm');
  if (!redeemForm) return;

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
      launchConfetti(els.confettiLayer);
      showToast(res.notification.message);
      await refreshAllPanels();
      await openDossier(item.id);
    } catch (err) {
      showInlineFormError('redeemResult', err.message);
      btn.disabled = false;
      btn.textContent = t('confirmHandover');
    }
  });
}

function bindDossierActions(item, myToken) {
  els.dossierContent.querySelectorAll('.jump-case-btn').forEach((btn) => {
    btn.addEventListener('click', () => openDossier(btn.dataset.id));
  });
  els.dossierContent.querySelectorAll('.verify-mic-btn').forEach((btn) => {
    attachVoiceButton(btn, document.getElementById(btn.dataset.target));
  });
  document.getElementById('playVictoryGameBtn')?.addEventListener('click', () => {
    if (victoryGame) victoryGame.open();
  });
  document.getElementById('skipVictoryGameBtn')?.addEventListener('click', () => {
    state.skippedVictoryItems.add(item.id);
    document.getElementById('victoryUnlockCard')?.remove();
  });

  bindMatchAction(item);
  bindReturnAction(item, myToken);
  bindContactExchange(item);
  bindVerifyForms(item);
  bindHandoverForm(item);
}

/**
 * Loads item details, matches, claims, and activity timeline into the Case Dossier modal.
 * @param {string} itemId
 */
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
                    <button type="button" id="playVictoryGameBtn" class="btn-primary" style="width:auto;">${escapeHtml(t('playVictoryGame'))}</button>
                    <button type="button" id="skipVictoryGameBtn" class="btn-secondary">${escapeHtml(t('skipGame'))}</button>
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
          ? `<div class="dossier-section">
              <div class="dossier-section-head">
                <h3>${escapeHtml(t('verifierTitle'))}</h3>
                <span class="score-pill">${escapeHtml(t('attemptsStatus', { used: attemptStats?.attemptsUsed ?? 0, max: attemptStats?.maxAttempts ?? 3 }))}</span>
              </div>
              <p class="subtitle" style="margin-bottom:10px;">${escapeHtml(t('verifierSubtitle'))}</p>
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
                      <button type="submit" id="redeemBtn" class="btn-secondary" style="margin-top:18px;">${escapeHtml(t('confirmHandover'))}</button>
                    </form>
                    <div id="redeemResult" class="form-message hidden"></div>`
                  : ''
              }
              <div id="claimsList">${renderClaimsSection(claims)}</div>
            </div>`
          : ''
      }

      <div class="dossier-section">
        <h3 style="margin-bottom:12px;">${escapeHtml(t('caseTimelineTitle'))}</h3>
        <div class="timeline">${activities.length ? renderTimelineSteps(activities, { showCaseButton: false }) : `<p class="subtitle">${escapeHtml(t('noActivity'))}</p>`}</div>
      </div>
    `;

    animateScoreRings(els.dossierContent);
    bindDossierActions(item, myToken);
  } catch (err) {
    renderStatePanel(els.dossierContent, {
      kind: 'error',
      icon: 'alert',
      message: `${t('errorLoadTitle')} ${err.message}`,
      onRetry: () => openDossier(itemId),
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
  window.addEventListener('hashchange', () => applyRoute(parseHashRoute()));
  els.mobileMenuBtn.addEventListener('click', () => setMobileMenu(!state.mobileMenuOpen));
  els.notifBellBtn.addEventListener('click', () => navigateTo('notifications'));

  els.languageSwitcher.addEventListener('change', async () => {
    await loadLanguage(els.languageSwitcher.value);
    goToWizardStep(state.wizardStep);
    await refreshAllPanels();
    if (state.activeItemId) await openDossier(state.activeItemId);
  });

  const startFromHero = (type) => {
    setReportType(type);
    goToWizardStep(1);
    saveDraft();
    navigateTo('report');
  };

  els.heroLostBtn.addEventListener('click', () => startFromHero('lost'));
  els.heroFoundBtn.addEventListener('click', () => startFromHero('found'));
  els.wizardStepPills.forEach((pill) => pill.addEventListener('click', () => goToWizardStep(Number(pill.dataset.step))));
  document.querySelectorAll('.wizard-next-btn').forEach((btn) => btn.addEventListener('click', () => goToWizardStep(Number(btn.dataset.next))));
  document.querySelectorAll('.wizard-prev-btn').forEach((btn) => btn.addEventListener('click', () => goToWizardStep(Number(btn.dataset.prev))));

  els.typeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setReportType(btn.dataset.type);
      saveDraft();
    });
  });

  ['description', 'location', 'eventTime', 'reporterName', 'contactDetails', 'privateDetails'].forEach((id) => {
    els[id]?.addEventListener('input', saveDraft);
  });
  els.privacyProtectedInput?.addEventListener('change', saveDraft);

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

  els.clearMyCasesBtn?.addEventListener('click', () => {
    els.clearConfirmBox?.classList.remove('hidden');
    els.confirmClearDeviceBtn?.focus();
  });
  els.cancelClearDeviceBtn?.addEventListener('click', () => {
    els.clearConfirmBox?.classList.add('hidden');
    els.clearMyCasesBtn?.focus();
  });
  els.confirmClearDeviceBtn?.addEventListener('click', async () => {
    clearStoredDeviceTokens();
    els.clearConfirmBox?.classList.add('hidden');
    showToast(t('clearedDeviceToast'));
    await refreshAllPanels();
    if (state.activeItemId) await openDossier(state.activeItemId);
  });

  els.agentFilterSelect.addEventListener('change', async () => {
    state.agentFilter = els.agentFilterSelect.value;
    const { activities } = await api.fetchActivities(state.agentFilter);
    renderActivities(activities);
  });

  els.itemImage.addEventListener('change', () => previewSelectedFile(els.itemImage.files?.[0]));
  els.clearImageBtn.addEventListener('click', clearImageSelection);
  bindDragAndDrop();

  els.reportForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitReportForm();
  });
  els.retrySubmitBtn.addEventListener('click', submitReportForm);

  window.addEventListener('online', () => {
    if (!els.retrySubmitBtn.classList.contains('hidden')) showToast(t('draftRestored'));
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
    }, SEARCH_DEBOUNCE_MS);
  });

  els.closeModalBtn.addEventListener('click', closeDossier);
  els.modalBackdrop.addEventListener('click', closeDossier);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (state.mobileMenuOpen) {
      setMobileMenu(false);
      els.mobileMenuBtn?.focus();
    } else if (!els.dossierModal.classList.contains('hidden')) {
      closeDossier();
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
