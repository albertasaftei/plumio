import type { StartMiddleware } from "@solidjs/vite-plugin";
import { proxyToBackend } from "../../frontend/src/lib/server/backend-proxy";

const middleware: StartMiddleware = ({ request }, next) => {
  if (new URL(request.url).pathname.startsWith("/api/")) {
    return proxyToBackend(request);
  }
  return next();
};

export default middleware;
