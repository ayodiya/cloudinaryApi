# Cloudinary Upload API

A small Express API that accepts attachments, uploads them to Cloudinary, and
returns the public URL plus the original name and MIME type:

```json
{
  "name": "main-sample.png",
  "type": "image/png",
  "url": "https://res.cloudinary.com/dqgalrfu4/image/upload/v1796661845/main-sample.png",
  "publicId": "uploads/main-sample-1796661845123-a1b2c3.png",
  "bytes": 723918,
  "width": 1200,
  "height": 800,
  "format": "png"
}
```

`POST /api/upload` returns many files at once:

```json
{ "success": true, "files": [ { "name": "...", "type": "...", "url": "..." } ] }
```

`POST /api/upload/single` returns the object above directly (no wrapper), which
matches the response shape you described.

---

## 1. About the `blobUrl` in your payload

A URL like `blob:https://onecompany.inhouz.io/58764c39-...` is created by
`URL.createObjectURL()` **inside the browser**. It does not exist on the server,
so the server cannot download it.

Send the actual file bytes instead. There are three supported ways:

| Input | Works? | Notes |
| --- | --- | --- |
| `multipart/form-data` with the real file | ✅ recommended | Browser sends bytes |
| Base64 / data URL in JSON | ✅ | Useful for small files |
| Public `http(s)://` URL | ✅ | Cloudinary fetches it |
| `blob:` URL in JSON | ❌ | Browser-only; API returns a clear 400 |

If your app only keeps the `taskAttachmentFile` metadata, convert the blob to a
`Blob` in the browser first (see the frontend example below).

---

## 2. Setup

```bash
npm install
```

Open `.env` and paste the values from
[Cloudinary Console → Dashboard](https://console.cloudinary.com/console):

```env
CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=123456789012345
CLOUDINARY_API_SECRET=your-api-secret
CLOUDINARY_FOLDER=uploads
PORT=3000
```

You need **all three** values. The API key alone is not enough; Cloudinary also
needs the cloud name and the secret to sign uploads. Alternatively use one line:

```env
CLOUDINARY_URL=cloudinary://123456789012345:your-api-secret@your-cloud-name
```

Start the server:

```bash
npm run dev     # auto-reload
# or
npm start
```

- Test page: <http://localhost:3000>
- Health check: `GET http://localhost:3000/health`
- Upload: `POST http://localhost:3000/api/upload`

The server refuses to start if credentials are missing, with a message naming
the missing variables.

> The `CLOUDINARY_API_SECRET` must stay on the server. Never put it in frontend
> code or a public repository.

Optional hardening: set `UPLOAD_API_KEY=some-long-random-string` in `.env`. All
`/api` requests must then include `x-api-key: some-long-random-string` (or
`Authorization: Bearer some-long-random-string`). Leave it empty to disable
authentication during local development.

---

## 3. Endpoints

### `POST /api/upload`

Accepts up to `MAX_FILES` (default 10) files, each up to `MAX_FILE_SIZE_MB`
(default 20 MB).

- `multipart/form-data`: any field name works (`files`, `taskAttachmentFile`,
  `file`, ...). Send one or more parts.
- `application/json` (choose one per item):
  - `{ "url": "https://example.com/photo.png" }` — public URL
  - `{ "dataUrl": "data:image/png;base64,..." }` — data URL
  - `{ "base64": "iVBORw0KGgo...", "type": "image/png" }` — raw base64
  - optional `filename` / `name` to control the returned file name
- The array can be sent as `files`, `taskAttachmentFile`, `attachments`, or
  `file`.

```bash
# One file
curl -F "files=@./d4u15.webp" http://localhost:3000/api/upload

# Several files
curl \
  -F "files=@./main-sample.png" \
  -F "files=@./document.pdf" \
  http://localhost:3000/api/upload
```

```bash
# Remote URL
curl -X POST http://localhost:3000/api/upload \
  -H "Content-Type: application/json" \
  -d '{"files":[{"url":"https://example.com/main-sample.png"}]}'

# Base64
curl -X POST http://localhost:3000/api/upload \
  -H "Content-Type: application/json" \
  -d '{"files":[{"filename":"main-sample.png","type":"image/png","dataUrl":"data:image/png;base64,iVBORw0KGgo..."}]}'
```

Response `201`:

```json
{
  "success": true,
  "files": [
    {
      "name": "d4u15.webp",
      "type": "image/webp",
      "url": "https://res.cloudinary.com/your-cloud/image/upload/v1796661845/d4u15-1796661845123-a1b2c3.webp",
      "publicId": "uploads/d4u15-1796661845123-a1b2c3",
      "bytes": 723918,
      "width": 1200,
      "height": 800,
      "format": "webp"
    }
  ]
}
```

### `POST /api/upload/single`

Same inputs, but returns the attachment object directly:

```json
{
  "name": "main-sample.png",
  "type": "image/png",
  "url": "https://res.cloudinary.com/.../main-sample.png",
  "publicId": "...",
  "bytes": 123456
}
```

### `POST /api/delete`

Deletes an uploaded asset by `publicId`. Use the `publicId` returned by the
upload response (for images Cloudinary omits the file extension there).

```bash
curl -X POST http://localhost:3000/api/delete \
  -H "Content-Type: application/json" \
  -d '{"publicId":"uploads/d4u15-1796661845123-a1b2c3","resourceType":"image"}'
```

`resourceType` is `image` (default), `video`, or `raw`. If deletion fails
because the type is wrong, retry with another type.

### `GET /health`

```json
{ "status": "ok", "service": "cloudinary-upload-api", "folder": "uploads", "maxFileSizeMB": 20, "maxFiles": 10, "time": "..." }
```

---

## 4. Frontend usage

### If you already have `File` objects

```js
async function uploadFiles(files) {
  const form = new FormData();
  for (const file of files) form.append('files', file, file.name);

  const response = await fetch('http://localhost:3000/api/upload', {
    method: 'POST',
    body: form,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);

  return data.files; // [{ name, type, url, ... }]
}
```

### If you only have your `taskAttachmentFile` array

The blob URLs work in the browser that created them, so read them back into a
`Blob` before uploading:

```js
// taskAttachmentFile = [{ filename, size, type, lastModified, blobUrl }]
async function uploadTaskAttachments(taskAttachmentFile) {
  const form = new FormData();

  for (const attachment of taskAttachmentFile) {
    const response = await fetch(attachment.blobUrl);
    if (!response.ok) throw new Error(`Cannot read ${attachment.filename}`);
    const blob = await response.blob();
    form.append('files', blob, attachment.filename);
  }

  const uploadResponse = await fetch('http://localhost:3000/api/upload', {
    method: 'POST',
    body: form,
  });
  const data = await uploadResponse.json();
  if (!uploadResponse.ok) throw new Error(data.error);

  return data.files;
}
```

> Best practice: keep the `File` object from the `<input type="file">` (or the
> drop event) instead of only storing the blob URL. Blob URLs are temporary and
> die when the tab is reloaded or closed.

### React example

```jsx
const [attachments, setAttachments] = useState([]);

async function handleUpload() {
  const form = new FormData();
  for (const file of attachments) form.append('files', file, file.name);

  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/upload`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);

  // data.files -> [{ name, type, url }]
  console.log(data.files);
}
```

---

## 5. Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `CLOUDINARY_CLOUD_NAME` | — | Cloudinary cloud name (required) |
| `CLOUDINARY_API_KEY` | — | API key (required) |
| `CLOUDINARY_API_SECRET` | — | API secret (required, server only) |
| `CLOUDINARY_URL` | — | Alternative to the three values above |
| `CLOUDINARY_FOLDER` | `uploads` | Folder inside Cloudinary |
| `PORT` | `3000` | HTTP port |
| `CORS_ORIGIN` | all | Comma-separated allowed origins, e.g. `https://app.example.com` |
| `MAX_FILE_SIZE_MB` | `20` | Max size per file |
| `MAX_FILES` | `10` | Max files per request |
| `JSON_BODY_LIMIT` | `25mb` | Max JSON body (base64 uploads) |
| `ALLOWED_MIME_TYPES` | all | Comma-separated allowlist, e.g. `image/jpeg,image/png,application/pdf` |
| `UPLOAD_API_KEY` | disabled | If set, clients must send `x-api-key: <value>` (or a Bearer token) |

Uploads use Cloudinary's `resource_type: "auto"`, so images, videos, PDFs, and
raw documents are all handled. Each upload gets a unique public id; the original
filename is preserved in the `name` field of the response.

---

## 6. Error responses

All errors are JSON:

```json
{ "success": false, "error": "File is too large. Max 20 MB per file." }
```

| Status | Meaning |
| --- | --- |
| `400` | No files, unsupported input, or a `blob:` URL |
| `404` | Delete target not found / unknown route |
| `413` | File or request body too large |
| `415` | MIME type blocked by `ALLOWED_MIME_TYPES` |
| `502` | Cloudinary rejected the upload (bad credentials, etc.) |

---

## 7. Project structure

```
cloudinaryApi/
├── .env                 # your credentials (git-ignored)
├── .env.example
├── public/index.html    # browser test page
├── src/
│   ├── config/cloudinary.js
│   ├── middleware/auth.js
│   ├── middleware/upload.js
│   ├── routes/upload.js
│   ├── services/cloudinaryService.js
│   └── server.js
└── package.json
```

## 8. Deployment notes

- Set the same environment variables on your host (Render, Railway, Fly.io,
  Docker, VPS, ...).
- Keep the secret server-side; expose only this API to the browser.
- Set `CORS_ORIGIN` to your frontend domain in production.
- The API streams files through memory (up to `MAX_FILE_SIZE_MB` each). Keep the
  limit reasonable for your server's RAM.
- Cloudinary free plans have monthly transformation/storage quotas; check the
  dashboard if uploads start failing.
