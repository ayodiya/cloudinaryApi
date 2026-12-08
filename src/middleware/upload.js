const multer = require('multer');

const maxFileSizeBytes = Number(process.env.MAX_FILE_SIZE_MB || 20) * 1024 * 1024;
const maxFiles = Number(process.env.MAX_FILES || 10);

const allowedMimeTypes = (process.env.ALLOWED_MIME_TYPES || '')
  .split(',')
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);

function isMimeTypeAllowed(mimetype) {
  if (allowedMimeTypes.length === 0) return true;

  const normalized = String(mimetype || '').toLowerCase();
  return allowedMimeTypes.some((allowed) => {
    // Support wildcards such as "image/*".
    if (allowed.endsWith('/*')) {
      return normalized.startsWith(allowed.slice(0, -1));
    }
    return normalized === allowed;
  });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxFileSizeBytes,
    files: maxFiles,
  },
  fileFilter(req, file, callback) {
    if (!isMimeTypeAllowed(file.mimetype)) {
      const error = new Error(
        `File type "${file.mimetype}" is not allowed. Allowed types: ${allowedMimeTypes.join(', ')}`
      );
      error.status = 415;
      return callback(error);
    }
    return callback(null, true);
  },
});

module.exports = {
  upload,
  maxFileSizeBytes,
  maxFiles,
  allowedMimeTypes,
};
