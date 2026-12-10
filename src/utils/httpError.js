/**
 * Creates a standardized Error with an HTTP status code and optional machine code.
 * @param {number} status
 * @param {string} message
 * @param {string} [code]
 * @returns {Error}
 */
function createHttpError(status, message, code = '') {
  const err = new Error(message);
  err.status = status;
  if (code) {
    err.code = code;
  }
  return err;
}

/**
 * Wraps an async Express route handler and forwards rejected promises to `next`.
 * @param {Function} fn
 * @returns {Function}
 */
function asyncRoute(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = {
  createHttpError,
  asyncRoute,
};
