const express = require('express')
const { upload } = require('../middleware/upload')
const { requireApiKey } = require('../middleware/auth')
const {
  uploadFromBuffer,
  uploadFromRemoteUrl,
  toAttachment,
  destroyAttachment
} = require('../services/cloudinaryService')

const router = express.Router()

router.use(requireApiKey)

const maxFileSizeBytes =
  Number(process.env.MAX_FILE_SIZE_MB || 20) * 1024 * 1024

function httpError (status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

function asString (value) {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Accepts either a real array or a JSON string that contains one (useful when
 * the client sends the attachments array as a multipart text field).
 */
function parseCandidate (value) {
  if (typeof value !== 'string') return value

  const trimmed = value.trim()
  if (!trimmed) return value

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed)
    } catch {
      return value
    }
  }

  return value
}

function collectItems (body = {}) {
  console.log('body', body)
  const raw =
    body.files ?? body.taskAttachmentFile ?? body.attachments ?? body.file

  let items = parseCandidate(raw)

  if (items !== undefined) {
    if (!Array.isArray(items)) items = [items]
    return items
  }

  if (
    body.url ||
    body.dataUrl ||
    body.base64 ||
    body.data ||
    body.content ||
    body.blobUrl
  ) {
    return [body]
  }

  return []
}

function decodeBase64Input (input, declaredMimeType) {
  let mimeType = declaredMimeType
  let content = input

  const dataUri = /^data:([^;,]*)(;base64)?,([\s\S]*)$/i.exec(input)
  if (dataUri) {
    if (!mimeType && dataUri[1]) mimeType = dataUri[1]

    if (dataUri[2]) {
      return { buffer: Buffer.from(dataUri[3], 'base64'), mimetype: mimeType }
    }

    return {
      buffer: Buffer.from(decodeURIComponent(dataUri[3]), 'utf8'),
      mimetype: mimeType
    }
  }

  return {
    buffer: Buffer.from(String(content).replace(/\s/g, ''), 'base64'),
    mimetype: mimeType
  }
}

async function uploadItem (item) {
  if (typeof item === 'string') item = { url: item }

  const name =
    asString(item.filename) ||
    asString(item.name) ||
    asString(item.original_filename)
  const type = asString(item.type) || asString(item.mimetype)
  const url = asString(item.url) || asString(item.secure_url)
  const blobUrl = asString(item.blobUrl) || asString(item.blob_url)
  const base64 =
    asString(item.base64) ||
    asString(item.dataUrl) ||
    asString(item.data) ||
    asString(item.content) ||
    (/^data:/i.test(url) ? url : '')

  if (base64) {
    const { buffer, mimetype } = decodeBase64Input(base64, type)

    if (buffer.length === 0) {
      throw httpError(400, 'The base64 payload is empty.')
    }
    if (buffer.length > maxFileSizeBytes) {
      throw httpError(
        413,
        `File is too large. Max ${Number(
          process.env.MAX_FILE_SIZE_MB || 20
        )} MB per file.`
      )
    }

    const result = await uploadFromBuffer(buffer, {
      filename: name || 'attachment',
      mimetype
    })

    return toAttachment(result, { filename: name, mimetype })
  }

  if (url && /^blob:/i.test(url)) {
    throw httpError(
      400,
      'blob: URLs only exist inside the browser and cannot be fetched by the server. ' +
        'Send the file with multipart/form-data, or convert it to base64 in the browser first.'
    )
  }

  if (blobUrl) {
    throw httpError(
      400,
      `"${blobUrl}" is a browser-only blob URL. Keep the original File object and send it with ` +
        'multipart/form-data, or read it in the browser with fetch(blobUrl).blob() and upload the bytes.'
    )
  }

  if (url && /^https?:\/\//i.test(url)) {
    const result = await uploadFromRemoteUrl(url, { filename: name })
    return toAttachment(result, { filename: name, mimetype: type })
  }

  throw httpError(
    400,
    'Each attachment needs a multipart file part, an http(s) URL, or base64/data URL content.'
  )
}

async function processUpload (req) {
  const files = Array.isArray(req.files) ? req.files : []

  if (files.length > 0) {
    const results = []
    for (const file of files) {
      const result = await uploadFromBuffer(file.buffer, {
        filename: file.originalname,
        mimetype: file.mimetype
      })
      results.push(
        toAttachment(result, {
          filename: file.originalname,
          mimetype: file.mimetype
        })
      )
    }
    return results
  }

  console.log('request body', req.body)
  const items = collectItems(req.body)
  if (items.length === 0) {
    throw httpError(
      400,
      'No files provided. Send multipart/form-data files, or JSON with url/base64/dataUrl.'
    )
  }

  const results = []
  for (const item of items) {
    results.push(await uploadItem(item))
  }
  return results
}

/**
 * POST /api/upload
 * multipart/form-data : any field name, one or more files
 * JSON                : { files: [{ url }] } or { files: [{ dataUrl }] }
 * Multiple files are returned as an array in `files`.
 */
router.post('/upload', upload.any(), async (req, res, next) => {
  try {
    const files = await processUpload(req)
    return res.status(201).json({ success: true, files })
  } catch (err) {
    return next(err)
  }
})

/**
 * POST /api/upload/single
 * Same as /api/upload but returns the attachment object directly:
 * { "name": "...", "type": "...", "url": "..." }
 */
router.post('/upload/single', upload.any(), async (req, res, next) => {
  try {
    const files = await processUpload(req)
    return res.status(201).json(files[0])
  } catch (err) {
    return next(err)
  }
})

/**
 * POST /api/delete
 * Body: { "publicId": "uploads/name-123", "resourceType": "image" }
 * resourceType is one of image | video | raw (default: image).
 */
router.post('/delete', async (req, res, next) => {
  try {
    const publicId =
      asString(req.body?.publicId) || asString(req.body?.public_id)
    const resourceType =
      asString(req.body?.resourceType) ||
      asString(req.body?.resource_type) ||
      'image'

    const result = await destroyAttachment(publicId, resourceType)

    if (result.result === 'not found') {
      return res.status(404).json({ success: false, result })
    }

    return res.json({ success: result.result === 'ok', result })
  } catch (error) {
    return next(error)
  }
})

module.exports = router
