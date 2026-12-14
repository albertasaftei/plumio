---
sidebar_position: 5
title: Environment Variables
---

# Environment Variables Reference

This page provides a comprehensive reference for all environment variables used in plumio. These variables control various aspects of the application's behavior, security, and storage.

## Required Variables

### JWT_SECRET

**Type:** `string`  
**Required:** Yes  
**Default:** None

Secret key used to sign and verify JSON Web Tokens (JWT) for user authentication sessions.

**How to generate:**

```bash
openssl rand -base64 32
```

**Example:**

```env
JWT_SECRET=mT8vK3pL9nX2qW5yR7jH4gF6dS1aZ0xC
```

:::danger Security Warning
This must be a strong, random string. Never use a simple password or commit this to version control. If this value is compromised, all user sessions will need to be invalidated.
:::

---

### ENCRYPTION_KEY

**Type:** `string` (hex)  
**Required:** Yes (if `ENABLE_ENCRYPTION=true`)  
**Default:** None  
**Format:** 64 hexadecimal characters (32 bytes)

Encryption key used for AES-256 encryption of document content when encryption is enabled.

**How to generate:**

```bash
openssl rand -hex 32
```

**Example:**

```env
ENCRYPTION_KEY=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6a7b8c9d0e1f2
```

:::warning Important

- Must be exactly 64 hexadecimal characters (32 bytes)
- Keep this key secure and backed up
- If lost, encrypted documents cannot be recovered
- Changing this key will make existing encrypted documents unreadable
  :::

---

## Backend Configuration

### BACKEND_INTERNAL_PORT

**Type:** `number`  
**Required:** No  
**Default:** `3001`

The port on which the backend API server listens internally within the container.

**Example:**

```env
BACKEND_INTERNAL_PORT=3001
```

:::tip
In most cases, you don't need to change this. Use Docker port mapping instead to expose the backend on a different external port.
:::

---

### DOCUMENTS_PATH

**Type:** `string` (file path)  
**Required:** No  
**Default:** `./documents`

Path where markdown documents are stored on the filesystem.

**Docker default:**

```env
DOCUMENTS_PATH=/data/documents
```

**Local development:**

```env
DOCUMENTS_PATH=./documents
```

:::info
In Docker deployments, this should point to a location within the mounted volume to ensure persistence.
:::

---

### DB_PATH

**Type:** `string` (file path)  
**Required:** No  
**Default:** `./plumio.db`

Path to the SQLite database file.

**Docker default:**

```env
DB_PATH=/data/plumio.db
```

**Local development:**

```env
DB_PATH=./plumio.db
```

---

### ALLOWED_ORIGINS

**Type:** `string` (URL or comma-separated URLs)  
**Required:** No  
**Default:** `*` (development only)

Comma-separated list of allowed origins for CORS (Cross-Origin Resource Sharing). This controls which domains can make requests to the API.

**Single origin:**

```env
ALLOWED_ORIGINS=http://localhost:3000
```

**Multiple origins:**

```env
ALLOWED_ORIGINS=http://localhost:3000,https://plumio.yourdomain.com,https://notes.company.com
```

**Production example:**

```env
ALLOWED_ORIGINS=https://plumio.yourdomain.com
```

:::warning Production Security
In production, always specify exact origins. Never use `*` in production as it allows requests from any domain, creating security vulnerabilities.
:::

---

### ENABLE_ENCRYPTION

**Type:** `boolean`  
**Required:** No  
**Default:** `true`

Enable or disable AES-256 encryption for document content at rest.

**Values:**

- `true` - Enable encryption (requires valid `ENCRYPTION_KEY`)
- `false` - Disable encryption

**Example:**

```env
ENABLE_ENCRYPTION=true
```

:::info When to use encryption

- **Enable** if you're storing sensitive information and want an extra layer of security
- **Disable** for better performance if server-level encryption is sufficient
- Documents created with encryption enabled cannot be read if encryption is later disabled without the same key
  :::

---

### NODE_ENV

**Type:** `string`  
**Required:** No  
**Default:** `development`

Specifies the environment in which the application is running.

**Values:**

- `production` - Optimized for production use
- `development` - Includes debugging features

**Example:**

```env
NODE_ENV=production
```

---

### MAX_ATTACHMENT_SIZE_MB

**Type:** `number`  
**Required:** No  
**Default:** `25`

Maximum allowed file size for a single attachment upload, in megabytes.

**Example:**

```env
MAX_ATTACHMENT_SIZE_MB=50
```

:::tip
Set this lower if you want to limit disk usage, or higher if your users regularly attach large files (e.g. videos, large PDFs).
:::

---

### ALLOWED_ATTACHMENT_TYPES

**Type:** `string` (comma-separated MIME type prefixes)  
**Required:** No  
**Default:** `image/,application/pdf,text/,application/msword,application/vnd.openxmlformats,application/vnd.ms-,video/,audio/`

Comma-separated list of allowed MIME type prefixes for file attachments. Any uploaded file whose MIME type does not start with one of these prefixes will be rejected with a `400` error.

**Example — images and PDFs only:**

```env
ALLOWED_ATTACHMENT_TYPES=image/,application/pdf
```

**Example — add zip files:**

```env
ALLOWED_ATTACHMENT_TYPES=image/,application/pdf,text/,application/zip,application/x-zip-compressed
```

:::info
Matching is prefix-based, so `image/` allows `image/png`, `image/jpeg`, `image/webp`, etc. The default set covers images, PDFs, plain text, Microsoft Office formats (Word, Excel, PowerPoint), and common audio/video types.
:::

---

### ALLOW_PRIVATE_SYNC_ENDPOINTS

Allows organization admins to configure S3 sync endpoints on private networks, such as a self-hosted MinIO instance. This setting applies to all organizations on the instance.

- **Default:** `false`
- **Required:** No

By default, the backend blocks non-public S3 destinations, including loopback and link-local addresses. Set this variable to `true` only if you trust every organization admin on the instance to direct S3 sync requests to services reachable from the backend.

```bash
ALLOW_PRIVATE_SYNC_ENDPOINTS=true
```

Set the variable in the backend environment and restart the backend to apply it. With the provided Docker Compose files, set it in `.env` and recreate the `plumio` service.

## Optional Email / Password Reset

These variables are only needed if you want plumio to send password reset emails. If they are not configured, the app still works normally, but the forgot-password flow will be unavailable.

### SMTP_HOST

**Type:** `string`  
**Required:** No  
**Default:** None

SMTP server hostname used to send password reset emails.

**Example:**

```env
SMTP_HOST=smtp.gmail.com
```

---

### SMTP_PORT

**Type:** `number`  
**Required:** No  
**Default:** `587`

SMTP server port used to send password reset emails.

**Example:**

```env
SMTP_PORT=587
```

---

### SMTP_USER

**Type:** `string`  
**Required:** No  
**Default:** None

SMTP username used for authentication with your mail provider.

**Example:**

```env
SMTP_USER=your-email@gmail.com
```

---

### SMTP_PASS

**Type:** `string`  
**Required:** No  
**Default:** None

SMTP password or app password used for authentication with your mail provider.

**Example:**

```env
SMTP_PASS=your-app-password
```

:::tip Gmail users
If you use Gmail, enable 2-Step Verification on your Google account and generate an App Password. Do not use your normal Gmail password here.
:::

---

### SMTP_FROM

**Type:** `string`  
**Required:** No  
**Default:** None

Sender address shown in password reset emails.

**Example:**

```env
SMTP_FROM="Plumio <your-email@gmail.com>"
```

---

### APP_URL

**Type:** `string` (URL)  
**Required:** No  
**Default:** `http://localhost:3000`

Base URL used when generating password reset links.

**Local example:**

```env
APP_URL=http://localhost:3000
```

**Production example:**

```env
APP_URL=https://notes.example.com
```

:::warning Production recommendation
If you enable password reset emails in production, set `APP_URL` to your public plumio URL so reset links point to the correct domain.
:::

---

## Frontend Configuration

### VITE_API_URL

**Type:** `string` (URL)  
**Required:** Yes (for local development)  
**Default:** None

URL of the backend API server. Used by the frontend to make API requests.

**Development:**

```env
VITE_API_URL=http://localhost:3001
```

**Production:**

```env
VITE_API_URL=https://api.plumio.yourdomain.com
```

:::note Docker Deployment
This variable is not needed in Docker deployments as the frontend and backend are bundled together and communicate internally.
:::

---

## Docker-Specific Variables

### FRONTEND_URL

**Type:** `string` (hostname)  
**Required:** No  
**Default:** `localhost`

The hostname where the frontend will be accessible. Used to construct `ALLOWED_ORIGINS`.

**Example:**

```env
FRONTEND_URL=plumio.yourdomain.com
```

---

### FRONTEND_PORT

**Type:** `number`  
**Required:** No  
**Default:** `3000`

The port on which the frontend will be accessible. Used to construct `ALLOWED_ORIGINS`.

**Example:**

```env
FRONTEND_PORT=443
```

---

## Complete Configuration Examples

### Minimal Configuration (.env)

For basic Docker deployment:

```env
JWT_SECRET=your-generated-jwt-secret-here
ENCRYPTION_KEY=your-generated-encryption-key-here
FRONTEND_URL=localhost
FRONTEND_PORT=3000
```

### Production Configuration (.env)

For production with reverse proxy:

```yaml
# Security
JWT_SECRET=mT8vK3pL9nX2qW5yR7jH4gF6dS1aZ0xC
ENCRYPTION_KEY=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6a7b8c9d0e1f2

# Deployment
FRONTEND_URL=plumio.yourdomain.com
FRONTEND_PORT=443
NODE_ENV=production
```

### Local Development Configuration

Backend `.env`:

```env
BACKEND_INTERNAL_PORT=3001
DOCUMENTS_PATH=./documents
DB_PATH=./plumio.db
JWT_SECRET=dev-secret-change-in-production
ENCRYPTION_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
ENABLE_ENCRYPTION=false
ALLOWED_ORIGINS=http://localhost:3000
MAX_ATTACHMENT_SIZE_MB=25
ALLOWED_ATTACHMENT_TYPES=image/,application/pdf,text/,application/msword,application/vnd.openxmlformats,application/vnd.ms-,video/,audio/
```

Frontend `.env`:

```env
VITE_API_URL=http://localhost:3001
```

---

## Troubleshooting

### "ENCRYPTION_KEY must be exactly 64 hexadecimal characters"

Your encryption key is invalid. Generate a new one:

```bash
openssl rand -hex 32
```

### CORS errors in browser console

Check that `ALLOWED_ORIGINS` includes your frontend URL:

```env
ALLOWED_ORIGINS=http://localhost:3000
```

### Database file not found

Verify `DB_PATH` points to a valid location with write permissions:

```bash
docker-compose exec plumio ls -la /data/
```

### Documents not persisting

Ensure `DOCUMENTS_PATH` is within the mounted Docker volume:

```yaml
volumes:
  - plumio-data:/data
```

```env
DOCUMENTS_PATH=/data/documents
```
