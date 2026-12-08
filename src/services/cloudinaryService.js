const crypto = require('crypto');
const path = require('path');
const mime = require('mime-types');
const cloudinary = require('../config/cloudinary');

function sanitizeBaseName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .toLowerCase();
}

function buildOptions(filename) {
  const originalName = path.basename(String(filename || 'attachment'));
  const ext = path.extname(originalName);
  const base = sanitizeBaseName(path.basename(originalName, ext)) || 'attachment';
  const unique = `${base}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  const options = {
    // Keep the extension in the public id so raw files (zip, docx, ...) keep it.
    public_id: `${unique}${ext}`,
    resource_type: 'auto',
    overwrite: false,
    invalidate: true,
  };

  if (process.env.CLOUDINARY_FOLDER) {
    options.folder = process.env.CLOUDINARY_FOLDER;
  }

  return options;
}

function uploadFromBuffer(buffer, { filename, mimetype } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Cannot upload an empty file.');
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      buildOptions(filename),
      (error, result) => {
        if (error) return reject(error);
        return resolve(result);
      }
    );
    stream.end(buffer);
  });
}

function uploadFromRemoteUrl(url, { filename } = {}) {
  const fallbackName = (() => {
    try {
      const pathname = new URL(url).pathname;
      return decodeURIComponent(path.basename(pathname)) || 'attachment';
    } catch {
      return 'attachment';
    }
  })();

  return cloudinary.uploader.upload(url, buildOptions(filename || fallbackName));
}

function getMimeType(result, providedMimeType) {
  if (providedMimeType) return providedMimeType;

  const fromFormat = result.format ? mime.lookup(result.format) : false;
  if (fromFormat) return fromFormat;

  if (result.resource_type && result.format) {
    return `${result.resource_type}/${result.format}`;
  }

  return 'application/octet-stream';
}

function toAttachment(result, { filename, mimetype } = {}) {
  let name = filename || result.original_filename || result.public_id || 'attachment';

  // Remote/base64 uploads may not carry a name with an extension. Re-add it.
  if (name && !path.extname(name) && result.format) {
    name = `${name}.${result.format}`;
  }

  const attachment = {
    name,
    type: getMimeType(result, mimetype),
    url: result.secure_url,
    publicId: result.public_id,
    bytes: result.bytes,
  };

  if (typeof result.width === 'number') attachment.width = result.width;
  if (typeof result.height === 'number') attachment.height = result.height;
  if (result.format) attachment.format = result.format;

  return attachment;
}

function destroyAttachment(publicId, resourceType = 'image') {
  if (!publicId) {
    const error = new Error('publicId is required.');
    error.status = 400;
    throw error;
  }

  return cloudinary.uploader.destroy(publicId, {
    resource_type: resourceType,
    invalidate: true,
  });
}

module.exports = {
  uploadFromBuffer,
  uploadFromRemoteUrl,
  toAttachment,
  destroyAttachment,
};
