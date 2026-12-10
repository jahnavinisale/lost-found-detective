const path = require('path');
require('dotenv').config();

const ROOT_DIR = path.resolve(__dirname, '..');

module.exports = {
  port: Number(process.env.PORT) || 3000,
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  rootDir: ROOT_DIR,
  uploadsDir: path.join(ROOT_DIR, 'uploads'),
  dataDir: path.join(ROOT_DIR, 'data'),
  dataFile: path.join(ROOT_DIR, 'data', 'items.json'),
  publicDir: path.join(ROOT_DIR, 'public'),
};
