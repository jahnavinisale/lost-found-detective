import { iconSvg } from './icons.js';
import { t } from './i18n.js';
import {
  escapeHtml,
  formatDateTime,
  isCaseSolved,
  isSafeUploadUrl,
  prefersReducedMotion,
} from './domUtils.js';

const SCORE_RING_RADIUS = 24;
const SCORE_RING_HIGH = 70;
const SCORE_RING_MEDIUM = 45;
const DESCRIPTION_TITLE_MAX_LEN = 48;

/**
 * Returns the localized or fallback description for an item.
 * @param {object} item
 * @returns {string}
 */
export function getDisplayDescription(item) {
  return item.localizedDescription || item.description;
}

/**
 * Returns the localized or fallback location for an item.
 * @param {object} item
 * @returns {string}
 */
export function getDisplayLocation(item) {
  return item.localizedLocation || item.location;
}

/**
 * Returns the localized item title with fallback to the truncated description.
 * @param {object} item
 * @returns {string}
 */
export function getDisplayTitle(item) {
  return item.localizedItemName || item.aiProfile?.itemName || getDisplayDescription(item).slice(0, DESCRIPTION_TITLE_MAX_LEN);
}

/**
 * Renders an item thumbnail or protected-image placeholder.
 * @param {object} item
 * @param {string} title
 * @returns {string}
 */
export function renderThumb(item, title) {
  if (item.sensitiveImageDetected || item.publicImageHidden) {
    return `<div class="case-thumb-sensitive">${iconSvg('shield', 'icon icon--sm')} <span>${escapeHtml(t('sensitiveImageHidden'))}</span></div>`;
  }
  if (isSafeUploadUrl(item.imageUrl)) {
    return `<img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(title)}" />`;
  }
  return `<div class="case-thumb-empty">${escapeHtml(t('noPhoto'))}</div>`;
}

/**
 * Renders the radar scanning animation HTML shown while matching runs.
 * @returns {string}
 */
export function renderScannerHtml() {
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

/**
 * Renders a circular SVG match-score ring.
 * @param {number} score
 * @returns {string}
 */
export function renderScoreRing(score) {
  const numericScore = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const circumference = 2 * Math.PI * SCORE_RING_RADIUS;
  const targetOffset = circumference * (1 - numericScore / 100);
  const tierClass = numericScore >= SCORE_RING_HIGH
    ? 'score-ring--high'
    : numericScore >= SCORE_RING_MEDIUM
      ? ''
      : 'score-ring--low';
  const initialOffset = prefersReducedMotion() ? targetOffset : circumference;

  return `
    <div class="score-ring ${tierClass}" data-target-offset="${targetOffset.toFixed(2)}">
      <svg viewBox="0 0 58 58" aria-hidden="true">
        <circle class="score-ring-track" cx="29" cy="29" r="${SCORE_RING_RADIUS}"></circle>
        <circle
          class="score-ring-fill"
          cx="29"
          cy="29"
          r="${SCORE_RING_RADIUS}"
          stroke-dasharray="${circumference.toFixed(2)}"
          stroke-dashoffset="${initialOffset.toFixed(2)}"
        ></circle>
      </svg>
      <span class="score-ring-text">${escapeHtml(numericScore)}%</span>
    </div>
  `;
}

/**
 * Animates circular score rings within a container unless reduced motion is enabled.
 * @param {ParentNode} [container]
 */
export function animateScoreRings(container = document) {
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

/**
 * Builds HTML for a single Case Board or My Cases card.
 * @param {object} item
 * @param {{ includeMyStatus?: boolean }} [options]
 * @returns {string}
 */
export function buildCaseCardHtml(item, { includeMyStatus = false } = {}) {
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

/**
 * Renders an agent activity timeline list.
 * @param {object[]} activities
 * @param {{ showCaseButton?: boolean }} [options]
 * @returns {string}
 */
export function renderTimelineSteps(activities, { showCaseButton = true } = {}) {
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

/**
 * Renders the Matcher leads list inside a dossier modal.
 * @param {object[]} matches
 * @returns {string}
 */
export function renderMatchesSection(matches) {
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

/**
 * Renders completed ownership verification claims inside a dossier modal.
 * @param {object[]} claims
 * @returns {string}
 */
export function renderClaimsSection(claims) {
  const completed = claims.filter((c) => c.status === 'completed');
  if (!completed.length) {
    return `<p class="subtitle">${escapeHtml(t('noCompletedClaims'))}</p>`;
  }

  return completed
    .map((c) => `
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
                  .map((qs, idx) => `<li>Q${idx + 1} (${escapeHtml(qs.score)}/100): ${escapeHtml(qs.feedback)}</li>`)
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
    `)
    .join('');
}

/**
 * Renders either the start-verification form or active 3-question answer form.
 * @param {object} item
 * @param {object|null} challenge
 * @param {object|null} attemptStats
 * @returns {string}
 */
export function renderChallengeForm(item, challenge, attemptStats) {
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
        .map((q, idx) => `
          <div class="field">
            <div class="label-with-mic">
              <label for="verifyAns${idx}">Q${idx + 1}: ${escapeHtml(q)}</label>
              <button type="button" class="voice-btn verify-mic-btn" data-target="verifyAns${idx}" title="${escapeHtml(t('voiceStart'))}"></button>
            </div>
            <input type="text" id="verifyAns${idx}" class="verify-answer-input" placeholder="${escapeHtml(t('answerPlaceholder'))}" required />
          </div>
        `)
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

/**
 * Renders the Police Station / Campus Security Desk confirmation form when pending.
 * @param {object|undefined} pendingClaim
 * @returns {string}
 */
export function renderInPersonDeskForm(pendingClaim) {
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

/**
 * Renders the mutual-consent secure contact exchange panel for a verified claim.
 * @param {object} item
 * @param {object[]} claims
 * @param {string|undefined} myToken
 * @param {Record<string, string>} claimTokens
 * @returns {string}
 */
export function renderContactExchangeSection(item, claims, myToken, claimTokens) {
  const verifiedClaim = claims.find((c) => c.verdict === 'verified');
  if (!verifiedClaim) return '';

  const ownerToken = claimTokens[verifiedClaim.id] || '';
  const activeToken = myToken || ownerToken;
  const role = myToken ? 'finder' : ownerToken ? 'owner' : null;
  const myConsent = role === 'finder'
    ? verifiedClaim.finderConsent
    : role === 'owner'
      ? verifiedClaim.ownerConsent
      : false;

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
              ? '<div id="unlockedContactsArea"><p class="subtitle">Loading unlocked contacts...</p></div>'
              : `<p class="form-message warning" style="margin:0;">${escapeHtml(t('waitingOtherParty'))}</p>`
      }
      <div id="contactExchangeError" class="form-message hidden" style="margin-top:8px;"></div>
    </div>
  `;
}
