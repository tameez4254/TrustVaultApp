const crypto = require('crypto');
const path = require('path');

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Strict allowlist of safe document types.
 * Active HTML/SVG/script/executable types are intentionally excluded to prevent
 * stored XSS and malware distribution during inline viewing.
 */
const ALLOWED_FILE_TYPES = {
  '.pdf': {
    mimes: ['application/pdf'],
    canonicalMime: 'application/pdf',
    verifySignature: (buf) => buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-',
  },
  '.png': {
    mimes: ['image/png'],
    canonicalMime: 'image/png',
    verifySignature: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a,
  },
  '.jpg': {
    mimes: ['image/jpeg', 'image/jpg'],
    canonicalMime: 'image/jpeg',
    verifySignature: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  '.jpeg': {
    mimes: ['image/jpeg', 'image/jpg'],
    canonicalMime: 'image/jpeg',
    verifySignature: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  '.txt': {
    mimes: ['text/plain'],
    canonicalMime: 'text/plain; charset=utf-8',
    verifySignature: (buf) => !buf.includes(0x00),
  },
  '.csv': {
    mimes: ['text/csv', 'application/csv', 'text/plain'],
    canonicalMime: 'text/csv; charset=utf-8',
    verifySignature: (buf) => !buf.includes(0x00),
  },
  '.docx': {
    mimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    canonicalMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    verifySignature: (buf) =>
      buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04,
  },
};

/**
 * Sanitizes a user-supplied filename for display and Content-Disposition headers,
 * rejecting path traversal sequences and stripping directory components.
 */
function sanitizeOriginalFilename(rawName) {
  if (!rawName || typeof rawName !== 'string') {
    throw new Error('Filename is required.');
  }

  // Reject explicit path traversal or null bytes before stripping
  if (rawName.includes('\0') || rawName.includes('..') || /[\\/]/.test(rawName)) {
    throw new Error('Invalid filename: path separators and traversal sequences are not allowed.');
  }

  const base = path.basename(rawName).trim();
  const cleaned = base.replace(/[^\w.\- ()]/g, '_').slice(0, 200);
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error('Invalid filename.');
  }
  return cleaned;
}

function validateUploadedFile(file) {
  if (!file || !file.buffer || file.buffer.length === 0) {
    const err = new Error('Uploaded file is empty or missing.');
    err.statusCode = 400;
    throw err;
  }

  if (file.size > MAX_FILE_SIZE_BYTES || file.buffer.length > MAX_FILE_SIZE_BYTES) {
    const err = new Error('File exceeds maximum allowed size of 10 MB.');
    err.statusCode = 400;
    throw err;
  }

  let safeFilename;
  try {
    safeFilename = sanitizeOriginalFilename(file.originalname);
  } catch (e) {
    const err = new Error(e.message);
    err.statusCode = 400;
    throw err;
  }

  const ext = path.extname(safeFilename).toLowerCase();
  const spec = ALLOWED_FILE_TYPES[ext];
  if (!spec) {
    const err = new Error(
      'Unsupported file type. Allowed extensions: .pdf, .png, .jpg, .jpeg, .txt, .csv, .docx'
    );
    err.statusCode = 400;
    throw err;
  }

  const normalizedMime = (file.mimetype || '').toLowerCase().split(';')[0].trim();
  if (!spec.mimes.includes(normalizedMime)) {
    const err = new Error('File MIME type does not match the allowed type for its extension.');
    err.statusCode = 400;
    throw err;
  }

  if (!spec.verifySignature(file.buffer)) {
    const err = new Error('File content signature does not match the declared file extension.');
    err.statusCode = 400;
    throw err;
  }

  const sha256Checksum = crypto.createHash('sha256').update(file.buffer).digest('hex');

  return {
    safeFilename,
    ext,
    canonicalMime: spec.canonicalMime,
    fileSize: file.buffer.length,
    sha256Checksum,
  };
}

/**
 * Generates an unpredictable storage object path completely independent of user input.
 */
function buildStoragePath(ownerId, ext) {
  const randomKey = crypto.randomUUID();
  return `vault/${ownerId}/${randomKey}${ext}`;
}

/**
 * Formats a safe RFC 6266 Content-Disposition header value.
 */
function buildContentDisposition(dispositionType, filename) {
  const safeAscii = filename.replace(/["\\\r\n]/g, '_');
  const encoded = encodeURIComponent(filename);
  return `${dispositionType}; filename="${safeAscii}"; filename*=UTF-8''${encoded}`;
}

module.exports = {
  MAX_FILE_SIZE_BYTES,
  ALLOWED_FILE_TYPES,
  sanitizeOriginalFilename,
  validateUploadedFile,
  buildStoragePath,
  buildContentDisposition,
};
