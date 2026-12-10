const ID_PATTERN = /^[a-zA-Z0-9_-]{4,64}$/;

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

function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', CSP_POLICY);
  next();
}

function createRateLimiter({
  windowMs = 60 * 1000,
  max = 120,
  message = 'Too many requests. Please wait a moment and try again.',
} = {}) {
  const buckets = new Map();

  function middleware(req, res, next) {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';

    let entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      if (buckets.size > 2000) {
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
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ error: message });
    }

    return next();
  }

  middleware.reset = () => buckets.clear();
  return middleware;
}

function stripControlChars(value) {
  return String(value ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
}

function isValidEntityId(id) {
  return ID_PATTERN.test(String(id || ''));
}

function createValidationError(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function validateTextField(value, { label, required = false, minLength = 0, maxLength = 500 }) {
  const cleaned = stripControlChars(value);
  if (required && !cleaned) {
    throw createValidationError(`${label} is required.`);
  }
  if (cleaned && minLength > 0 && cleaned.length < minLength) {
    throw createValidationError(`${label} must be at least ${minLength} characters.`);
  }
  if (cleaned.length > maxLength) {
    throw createValidationError(`${label} cannot exceed ${maxLength} characters.`);
  }
  return cleaned;
}

module.exports = {
  securityHeaders,
  createRateLimiter,
  stripControlChars,
  isValidEntityId,
  validateTextField,
  createValidationError,
};
