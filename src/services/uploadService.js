const fs = require('fs');
const fsPromises = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');

if (!fs.existsSync(config.uploadsDir)) {
  fs.mkdirSync(config.uploadsDir, { recursive: true });
}

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
};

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

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function makeStorage(prefix) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      if (!fs.existsSync(config.uploadsDir)) {
        fs.mkdirSync(config.uploadsDir, { recursive: true });
      }
      cb(null, config.uploadsDir);
    },
    filename: (_req, file, cb) => {
      // Never trust user-supplied filename extensions; map strictly from validated MIME type.
      const ext = MIME_TO_EXT[file.mimetype] || '.bin';
      const unique = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
      cb(null, `${prefix}-${unique}${ext}`);
    },
  });
}

function matchesMagicBytes(buf, mimetype) {
  if (!buf || buf.length < 4) return false;
  if (mimetype === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimetype === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimetype === 'image/gif') {
    const header = buf.subarray(0, 6).toString('ascii');
    return header === 'GIF87a' || header === 'GIF89a';
  }
  if (mimetype === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimetype === 'application/pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

async function verifyUploadedSignature(file) {
  if (!file || !file.path) return;
  let handle;
  try {
    handle = await fsPromises.open(file.path, 'r');
    const buffer = Buffer.alloc(16);
    const { bytesRead } = await handle.read(buffer, 0, 16, 0);
    await handle.close();
    handle = null;

    if (!matchesMagicBytes(buffer.subarray(0, bytesRead), file.mimetype)) {
      await fsPromises.rm(file.path, { force: true }).catch(() => {});
      const err = new Error('Uploaded file signature does not match an allowed format.');
      err.status = 400;
      throw err;
    }
  } catch (err) {
    if (handle) {
      await handle.close().catch(() => {});
    }
    if (err.status) throw err;
    await fsPromises.rm(file.path, { force: true }).catch(() => {});
    const wrapErr = new Error('Could not validate uploaded file.');
    wrapErr.status = 400;
    throw wrapErr;
  }
}

async function cleanupUploadedFile(file) {
  if (file && file.path) {
    await fsPromises.rm(file.path, { force: true }).catch(() => {});
  }
}

const upload = multer({
  storage: makeStorage('item'),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 25 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      const err = new Error('Only JPEG, PNG, WEBP, and GIF images are allowed.');
      err.status = 400;
      cb(err);
      return;
    }
    cb(null, true);
  },
});

const proofUpload = multer({
  storage: makeStorage('proof'),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 25 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_PROOF_TYPES.has(file.mimetype)) {
      const err = new Error('Proof must be an image (JPEG, PNG, WEBP, GIF) or PDF.');
      err.status = 400;
      cb(err);
      return;
    }
    cb(null, true);
  },
});

function wrapUpload(multerMiddleware) {
  return (req, res, next) => {
    multerMiddleware(req, res, async (err) => {
      if (err) return next(err);
      if (!req.file) return next();
      try {
        await verifyUploadedSignature(req.file);
        return next();
      } catch (sigErr) {
        return next(sigErr);
      }
    });
  };
}

module.exports = {
  MAX_UPLOAD_BYTES,
  ALLOWED_IMAGE_TYPES,
  ALLOWED_PROOF_TYPES,
  uploadSingleImage: wrapUpload(upload.single('image')),
  uploadProofFile: wrapUpload(proofUpload.single('proofFile')),
  cleanupUploadedFile,
};
