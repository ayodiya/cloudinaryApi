const { v2: cloudinary } = require('cloudinary');

let initialized = false;

function readConfig() {
  // CLOUDINARY_URL wins when present: cloudinary://key:secret@cloud_name
  if (process.env.CLOUDINARY_URL && process.env.CLOUDINARY_URL.trim()) {
    return { url: process.env.CLOUDINARY_URL.trim(), secure: true };
  }

  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

  const missing = [];
  if (!cloudName) missing.push('CLOUDINARY_CLOUD_NAME');
  if (!apiKey) missing.push('CLOUDINARY_API_KEY');
  if (!apiSecret) missing.push('CLOUDINARY_API_SECRET');

  if (missing.length > 0) {
    throw new Error(
      `Missing Cloudinary configuration: ${missing.join(', ')}. ` +
        'Add them to your .env file or to your hosting environment variables.'
    );
  }

  return {
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  };
}

function initCloudinary() {
  if (!initialized) {
    cloudinary.config(readConfig());
    initialized = true;
  }
  return cloudinary;
}

function isConfigured() {
  try {
    readConfig();
    return true;
  } catch {
    return false;
  }
}

module.exports = cloudinary;
module.exports.initCloudinary = initCloudinary;
module.exports.isConfigured = isConfigured;
