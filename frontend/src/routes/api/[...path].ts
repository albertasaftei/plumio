import type { APIEvent } from "@solidjs/start/server";
import { proxyToBackend } from "~/lib/server/backend-proxy";

const proxy = ({ request }: APIEvent) => proxyToBackend(request);

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const DELETE = proxy;
export const PATCH = proxy;
