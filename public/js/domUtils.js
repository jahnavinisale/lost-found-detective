import { iconSvg } from './icons.js';
import { t } from './i18n.js';

const CONFETTI_COLORS = ['#2563EB', '#16A34A', '#F59E0B', '#60A5FA', '#0F172A'];
const CONFETTI_COUNT = 32;
const CONFETTI_CLEANUP_MS = 3000;
const SAFE_UPLOAD_URL_RE = /^\/uploads\/[a-zA-Z0-9._-]+$/;

/**
 * Escapes HTML special characters for safe DOM innerHTML interpolation.
 * @param {*} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formats an ISO timestamp into the user's locale string.
 * @param {string} value
 * @returns {string}
 */
export function formatDateTime(value) {
  if (!value) return 'Unknown time';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString();
}

/**
 * Checks whether the browser prefers reduced motion.
 * @returns {boolean}
 */
export function prefersReducedMotion() {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Returns true if the item is closed as resolved or returned.
 * @param {{ status?: string }} item
 * @returns {boolean}
 */
export function isCaseSolved(item) {
  return item.status === 'returned' || item.status === 'resolved';
}

/**
 * Validates that an image URL points strictly to a local `/uploads/<filename>` path.
 * @param {string} url
 * @returns {boolean}
 */
export function isSafeUploadUrl(url) {
  return typeof url === 'string' && SAFE_UPLOAD_URL_RE.test(url);
}

/**
 * Renders confetti pieces over the viewport unless reduced motion is active.
 * @param {HTMLElement|null} confettiLayer
 */
export function launchConfetti(confettiLayer) {
  if (prefersReducedMotion() || !confettiLayer) return;

  confettiLayer.innerHTML = '';
  confettiLayer.classList.remove('hidden');

  for (let i = 0; i < CONFETTI_COUNT; i += 1) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.backgroundColor = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    piece.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 160)}px`);
    piece.style.setProperty('--rot', `${Math.round(360 + Math.random() * 540)}deg`);
    piece.style.setProperty('--dur', `${(1.6 + Math.random() * 1.1).toFixed(2)}s`);
    piece.style.animationDelay = `${(Math.random() * 0.28).toFixed(2)}s`;
    confettiLayer.appendChild(piece);
  }

  clearTimeout(launchConfetti.timer);
  launchConfetti.timer = setTimeout(() => {
    confettiLayer.classList.add('hidden');
    confettiLayer.innerHTML = '';
  }, CONFETTI_CLEANUP_MS);
}

/**
 * Renders a unified loading, empty, or error state panel with optional retry action.
 * @param {HTMLElement|null} container
 * @param {{ kind: string, icon: string, message: string, onRetry?: Function|null }} options
 */
export function renderStatePanel(container, { kind, icon, message, onRetry = null }) {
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
