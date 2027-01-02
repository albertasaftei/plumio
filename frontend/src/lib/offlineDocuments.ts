const cachePrefix = "plumio-offline-documents-v1-";
const maxAge = 7 * 24 * 60 * 60 * 1000;
const maxDocuments = 200;
const expiryHeader = "X-Plumio-Offline-Expires";
const encoder = new TextEncoder();

export const offlineSessionKey = "plumio_token";

function isCurrentSession(token: string) {
  return typeof window !== "undefined" && window.isSecureContext &&
    "caches" in window && localStorage.getItem(offlineSessionKey) === token;
}

function sessionExpiry(token: string) {
  const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  return typeof payload.exp === "number" ? payload.exp * 1000 : 0;
}

async function digest(text: string) {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function documentKey(token: string, path: string) {
  // Hash each path prefix so a removed folder can invalidate its descendants
  // without putting private filenames in the cache index.
  const parts = path.split("/").filter(Boolean);
  const prefixes = await Promise.all(parts.map((_, index) =>
    digest(token + "\0/" + parts.slice(0, index + 1).join("/")),
  ));
  return new URL("/.plumio-offline/" + prefixes.join("/"), location.origin).href;
}

async function deriveKey(token: string) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(token), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: encoder.encode(location.origin), info: encoder.encode(cachePrefix) },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function cipherOptions(iv: Uint8Array<ArrayBuffer>, path: string, expiresAt: number) {
  return { name: "AES-GCM", iv, additionalData: encoder.encode(JSON.stringify([path, expiresAt])) };
}

async function trimCache(cache: Cache, now: number) {
  const entries = await Promise.all((await cache.keys()).map(async (request) => ({
    request,
    expiresAt: Number((await cache.match(request))?.headers.get(expiryHeader)),
  })));
  entries.sort((a, b) => b.expiresAt - a.expiresAt);
  await Promise.all(entries
    .filter(({ expiresAt }, index) => expiresAt <= now || index >= maxDocuments)
    .map(({ request }) => cache.delete(request)));
}

export async function saveOfflineDocument(token: string, path: string, content: string) {
  try {
    if (!isCurrentSession(token)) return;
    const now = Date.now();
    const expiresAt = Math.min(now + maxAge, sessionExpiry(token));
    if (expiresAt <= now) return;
    const bytes = encoder.encode(content);

    const [session, request, key] = await Promise.all([digest(token), documentKey(token, path), deriveKey(token)]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt(cipherOptions(iv, path, expiresAt), key, bytes));
    const body = new Uint8Array(iv.length + ciphertext.length);
    body.set(iv);
    body.set(ciphertext, iv.length);

    if (!isCurrentSession(token)) return;
    const cache = await caches.open(cachePrefix + session);
    await cache.put(request, new Response(body, { headers: { [expiryHeader]: String(expiresAt) } }));
    if (!isCurrentSession(token)) {
      await cache.delete(request);
      return;
    }
    await trimCache(cache, now);
  } catch {
    // Unavailable storage must not interrupt online reading or saving.
  }
}

export async function loadOfflineDocument(token: string, path: string) {
  try {
    if (!isCurrentSession(token) || sessionExpiry(token) <= Date.now()) return;
    const [session, request] = await Promise.all([digest(token), documentKey(token, path)]);
    const response = await caches.match(request, { cacheName: cachePrefix + session });
    const expiresAt = Number(response?.headers.get(expiryHeader));
    if (!response || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) return;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const key = await deriveKey(token);
    const cleartext = await crypto.subtle.decrypt(cipherOptions(bytes.slice(0, 12), path, expiresAt), key, bytes.slice(12));
    if (isCurrentSession(token) && expiresAt > Date.now()) {
      return { content: new TextDecoder().decode(cleartext), expiresAt };
    }
  } catch {
    // Treat missing, corrupt, and inaccessible snapshots alike.
  }
}

export async function forgetOfflineDocuments(token: string, paths: string[]) {
  try {
    if (!isCurrentSession(token)) return;
    const name = cachePrefix + await digest(token);
    if (!(await caches.has(name))) return;
    const cache = await caches.open(name);
    const roots = await Promise.all(paths.map((path) => documentKey(token, path)));
    await Promise.all((await cache.keys())
      .filter(({ url }) => roots.some((root) => url === root || url.startsWith(root + "/")))
      .map((request) => cache.delete(request)));
  } catch {
    // Storage can be disabled or evicted independently of the session.
  }
}

export async function clearOfflineSession(token: string) {
  try {
    await caches.delete(cachePrefix + await digest(token));
  } catch {
    // The snapshots can no longer be read without this session token.
  }
}
