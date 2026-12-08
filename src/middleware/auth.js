const crypto = require('crypto');

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Optional protection so the upload API is not open to the whole internet.
 * Disabled by default. Enable it by setting UPLOAD_API_KEY, then send the key
 * in the `x-api-key` header (or `Authorization: Bearer <key>`).
 */
function requireApiKey(req, res, next) {
  const expected = (process.env.UPLOAD_API_KEY || '').trim();
  if (!expected) return next();

  const bearer = (req.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const provided = (req.get('x-api-key') || bearer || '').trim();

  if (provided && safeEqual(provided, expected)) return next();

  return res.status(401).json({
    success: false,
    error: 'Unauthorized. Provide a valid x-api-key header.',
  });
}

module.exports = { requireApiKey };
