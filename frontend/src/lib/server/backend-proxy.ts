// Read the backend port at runtime, not at build time.
// This respects the BACKEND_INTERNAL_PORT env var configured by the user.
const getBackendUrl = () =>
  `http://localhost:${process.env.BACKEND_INTERNAL_PORT || 3001}`;

export async function proxyToBackend(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const target = `${getBackendUrl()}${url.pathname}${url.search}`;

  const hasBody =
    request.method !== "GET" && request.method !== "HEAD";

  let body: BodyInit | undefined;
  let duplex: string | undefined;

  if (hasBody) {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      // Buffer multipart bodies as ArrayBuffer to avoid ReadableStream locking
      // issues when proxying through reverse proxies (e.g. Traefik with HTTP/2
      // → HTTP/1.1 downgrade). Streaming a ReadableStream through two fetch()
      // calls in Nitro can result in a locked/drained body reaching the backend.
      body = await request.arrayBuffer();
    } else {
      body = request.body ?? undefined;
      // Required for streaming request bodies in Node 18+
      duplex = "half";
    }
  }

  return fetch(target, {
    method: request.method,
    headers: request.headers,
    body,
    // @ts-ignore
    ...(duplex ? { duplex } : {}),
  });
}
