const { createHttpError } = require('../utils/httpError');

const ID_PATTERN = /^[a-zA-Z0-9_-]{4,64}$/;
const DEFAULT_RATE_WINDOW_MS = 60 * 1000;
const DEFAULT_RATE_LIMIT_MAX = 120;
const MAX_RATE_LIMIT_BUCKETS = 2000;
const MS_PER_SECOND = 1000;

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/**
 * Applies defensive HTTP security headers on every response.
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', CSP_POLICY);
  next();
}

/**
 * Creates an in-memory per-IP fixed-window rate limiter middleware.
 * @param {{ windowMs?: number, max?: number, message?: string }} [options]
 * @returns {Function}
 */
function createRateLimiter({
  windowMs = DEFAULT_RATE_WINDOW_MS,
  max = DEFAULT_RATE_LIMIT_MAX,
  message = 'Too many requests. Please wait a moment and try again.',
} = {}) {
  const buckets = new Map();

  function middleware(req, res, next) {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';

    let entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      if (buckets.size > MAX_RATE_LIMIT_BUCKETS) {
        for (const [k, v] of buckets.entries()) {
          if (now >= v.resetAt) buckets.delete(k);
        }
      }
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / MS_PER_SECOND));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ error: message });
    }

    return next();
  }

  middleware.reset = () => buckets.clear();
  return middleware;
}

/**
 * Strips non-printable ASCII control characters and trims surrounding whitespace.
 * @param {*} value
 * @returns {string}
 */
function stripControlChars(value) {
  return String(value ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
}

/**
 * Validates that an identifier matches safe alphanumeric/dash/underscore format.
 * @param {string} id
 * @returns {boolean}
 */
function isValidEntityId(id) {
  return ID_PATTERN.test(String(id || ''));
}

/**
 * Validates a string field against required, minLength, and maxLength rules.
 * @param {*} value
 * @param {{ label: string, required?: boolean, minLength?: number, maxLength?: number }} rules
 * @returns {string}
 */
function validateTextField(value, { label, required = false, minLength = 0, maxLength = 500 }) {
  const cleaned = stripControlChars(value);
  if (required && !cleaned) {
    throw createHttpError(400, `${label} is required.`);
  }
  if (cleaned && minLength > 0 && cleaned.length < minLength) {
    throw createHttpError(400, `${label} must be at least ${minLength} characters.`);
  }
  if (cleaned.length > maxLength) {
    throw createHttpError(400, `${label} cannot exceed ${maxLength} characters.`);
  }
  return cleaned;
}

module.exports = {
  securityHeaders,
  createRateLimiter,
  stripControlChars,
  isValidEntityId,
  validateTextField,
};
