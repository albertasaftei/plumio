import fs from "fs/promises";
import path from "path";
import { ALLOWED_ATTACHMENT_MIME_PREFIXES } from "../../../config.js";

export const DOCUMENTS_PATH = process.env.DOCUMENTS_PATH || "./documents";

const INLINE_ATTACHMENT_MIME_TYPES = new Set([
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export function normalizeMimeType(mimeType: string): string {
  return mimeType.split(";", 1)[0].trim().toLowerCase();
}

export function isInlineAttachmentMime(mimeType: string): boolean {
  return INLINE_ATTACHMENT_MIME_TYPES.has(normalizeMimeType(mimeType));
}

export function getAttachmentsDir(organizationId: number): string {
  return path.join(DOCUMENTS_PATH, `org-${organizationId}`, "attachments");
}

export function isAllowedMime(mimeType: string): boolean {
  const normalizedMimeType = normalizeMimeType(mimeType);
  if (normalizedMimeType === "image/svg+xml") return false;

  return ALLOWED_ATTACHMENT_MIME_PREFIXES.some((prefix) =>
    normalizedMimeType.startsWith(prefix.toLowerCase()),
  );
}

export function isSafeAttachmentFilename(filename: string): boolean {
  return (
    filename.length > 0 &&
    !/[\\/<>:"|?*\x00-\x1f\x7f]/.test(filename) &&
    !/[. ]$/.test(filename) &&
    !/^(?:con|conin\$|conout\$|prn|aux|nul|(?:com|lpt)[0-9\u00b9\u00b2\u00b3]) *(?:\.|$)/i.test(
      filename,
    )
  );
}

export async function writeUniqueAttachment(
  dir: string,
  originalName: string,
  contents: Buffer,
): Promise<string> {
  if (!isSafeAttachmentFilename(originalName)) {
    throw new Error("Invalid filename");
  }

  const ext = path.extname(originalName);
  const base = originalName.slice(0, originalName.length - ext.length);

  let candidate = originalName;
  for (let counter = 1; ; counter++) {
    try {
      await fs.writeFile(path.join(dir, candidate), contents, { flag: "wx" });
      return candidate;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      candidate = `${base} (${counter})${ext}`;
    }
  }
}

export function resolveAttachmentPath(
  relPath: string,
  organizationId: number,
): string | null {
  // relPath is expected as "org-{id}/attachments/{filename}"
  const expected = `org-${organizationId}/attachments/`;
  if (!relPath.startsWith(expected)) return null;

  const filename = relPath.slice(expected.length);
  if (!isSafeAttachmentFilename(filename)) return null;

  return path.join(getAttachmentsDir(organizationId), filename);
}
