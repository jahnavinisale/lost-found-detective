const path = require('path');
require('dotenv').config();

const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Resolves writable data and upload directories (using `/tmp` on Vercel).
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{ isVercel: boolean, dataDir: string, dataFile: string, uploadsDir: string }}
 */
function resolvePaths(env = process.env) {
  const isVercel = Boolean(env.VERCEL);
  const dataDir = isVercel ? '/tmp/data' : path.join(ROOT_DIR, 'data');
  const uploadsDir = isVercel ? '/tmp/uploads' : path.join(ROOT_DIR, 'uploads');
  const dataFile = isVercel ? '/tmp/data/items.json' : path.join(dataDir, 'items.json');

  return {
    isVercel,
    dataDir,
    dataFile,
    uploadsDir,
  };
}

const resolved = resolvePaths(process.env);

module.exports = {
  port: Number(process.env.PORT) || 3000,
  isVercel: resolved.isVercel,
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  rootDir: ROOT_DIR,
  uploadsDir: resolved.uploadsDir,
  dataDir: resolved.dataDir,
  dataFile: resolved.dataFile,
  publicDir: path.join(ROOT_DIR, 'public'),
  resolvePaths,
};
