const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');

if (!fs.existsSync(config.uploadsDir)) {
  fs.mkdirSync(config.uploadsDir, { recursive: true });
}

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_PROOF_TYPES = new Set([
  ...ALLOWED_IMAGE_TYPES,
  'application/pdf',
]);

function makeStorage(prefix) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      if (!fs.existsSync(config.uploadsDir)) {
        fs.mkdirSync(config.uploadsDir, { recursive: true });
      }
      cb(null, config.uploadsDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
      const unique = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      cb(null, `${prefix}-${unique}${ext}`);
    },
  });
}

const upload = multer({
  storage: makeStorage('item'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      cb(new Error('Only JPEG, PNG, WEBP, and GIF images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const proofUpload = multer({
  storage: makeStorage('proof'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_PROOF_TYPES.has(file.mimetype)) {
      cb(new Error('Proof must be an image (JPEG, PNG, WEBP, GIF) or PDF.'));
      return;
    }
    cb(null, true);
  },
});

module.exports = {
  uploadSingleImage: upload.single('image'),
  uploadProofFile: proofUpload.single('proofFile'),
};
