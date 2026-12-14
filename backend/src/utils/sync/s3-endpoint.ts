import { isIP } from "node:net";
import {
  assertPublicHttpHostname,
  isAllowedHttpUrl,
} from "../webhook-request.js";

export const INVALID_S3_ENDPOINT =
  "S3 endpoint must use HTTP(S) and resolve to an allowed destination";

export function allowsPrivateSyncEndpoints(): boolean {
  return process.env.ALLOW_PRIVATE_SYNC_ENDPOINTS === "true";
}

export async function isAllowedS3Endpoint(value: string): Promise<boolean> {
  if (value === "") return true;

  const allowPrivate = allowsPrivateSyncEndpoints();
  if (!isAllowedHttpUrl(value, allowPrivate)) return false;
  if (allowPrivate) return true;

  const { hostname } = new URL(value);
  // The URL check already classified IP literals, including bracketed IPv6.
  if (hostname.startsWith("[") || isIP(hostname)) return true;

  try {
    await assertPublicHttpHostname(hostname);
    return true;
  } catch {
    return false;
  }
}
