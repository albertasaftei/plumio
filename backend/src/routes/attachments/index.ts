import { Hono } from "hono";
import fs from "fs/promises";
import path from "path";
import {
  isUserActive,
  verifyToken,
  requirePermission,
} from "../../middlewares/auth.js";
import {
  attachmentQueries,
  memberQueries,
  apiKeyQueries,
} from "../../db/index.js";
import { ApiKeyContext, AuthContext } from "../../middlewares/auth.types.js";
import { MAX_ATTACHMENT_SIZE_MB } from "../../config.js";
import {
  getAttachmentsDir,
  isAllowedMime,
  isInlineAttachmentMime,
  isSafeAttachmentFilename,
  normalizeMimeType,
  resolveAttachmentPath,
  writeUniqueAttachment,
} from "./helpers/storage.js";
import { createHash } from "crypto";

type Variables = {
  user: AuthContext;
};

const attachmentsRouter = new Hono<{ Variables: Variables }>();

// ── Auth middleware (accepts Bearer header OR ?token= query param for <img src>) ──
// Also accepts API keys (plm_...) with the 'documents' permission
attachmentsRouter.use("*", async (c, next) => {
  const authHeader = c.req.header("Authorization");
  const token =
    authHeader?.replace("Bearer ", "") || c.req.query("token") || "";

  if (!token) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  // API key path
  if (token.startsWith("plm_")) {
    const hash = createHash("sha256").update(token).digest("hex");
    const apiKey = apiKeyQueries.findByHash.get(hash);

    if (!apiKey) {
      return c.json({ error: "Invalid API key" }, 401);
    }

    if (!isUserActive(apiKey.user_id)) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    if (apiKey.expires_at && new Date(apiKey.expires_at) < new Date()) {
      return c.json({ error: "API key has expired" }, 401);
    }

    const orgIdHeader = c.req.header("X-Org-Id");
    if (!orgIdHeader) {
      return c.json(
        { error: "X-Org-Id header is required for API key authentication" },
        400,
      );
    }
    const orgId = parseInt(orgIdHeader, 10);
    if (isNaN(orgId)) {
      return c.json({ error: "Invalid X-Org-Id header" }, 400);
    }

    const membership = memberQueries.findActiveMembership.get(
      orgId,
      apiKey.user_id,
    );
    if (!membership) {
      return c.json(
        {
          error: "API key owner is not a member of the specified organization",
        },
        403,
      );
    }

    apiKeyQueries.updateLastUsed.run(apiKey.id);

    const permissions = JSON.parse(apiKey.permissions) as string[];

    const ctx: ApiKeyContext = {
      userId: apiKey.user_id,
      username: "",
      isAdmin: false,
      currentOrgId: orgId,
      orgRole: membership.role,
      exp: 0,
      isApiKey: true,
      permissions,
    };
    c.set("user", ctx);
    await next();
    return;
  }

  // JWT path
  const user = await verifyToken(token);
  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  c.set("user", user);
  await next();
});

// POST /api/attachments/upload
attachmentsRouter.post(
  "/upload",
  requirePermission("documents:create"),
  async (c) => {
    const user = c.get("user");
    const organizationId = user.currentOrgId;
    if (!organizationId)
      return c.json({ error: "No organization context" }, 400);

    const body = await c.req.parseBody();
    const file = body["file"];
    const documentPath = body["documentPath"] as string | undefined;

    if (!file || typeof file === "string") {
      return c.json({ error: "No file provided" }, 400);
    }
    if (!documentPath) {
      return c.json({ error: "documentPath is required" }, 400);
    }
    if (!isSafeAttachmentFilename(file.name)) {
      return c.json({ error: "Invalid filename" }, 400);
    }

    // Size check
    const maxBytes = MAX_ATTACHMENT_SIZE_MB * 1024 * 1024;
    if (file.size > maxBytes) {
      return c.json(
        { error: `File exceeds maximum size of ${MAX_ATTACHMENT_SIZE_MB} MB` },
        400,
      );
    }

    // MIME check
    const mimeType = normalizeMimeType(
      file.type || "application/octet-stream",
    );
    if (!isAllowedMime(mimeType)) {
      return c.json({ error: `File type '${mimeType}' is not allowed` }, 400);
    }

    const attachmentsDir = getAttachmentsDir(organizationId);
    await fs.mkdir(attachmentsDir, { recursive: true });

    const uniqueFilename = await writeUniqueAttachment(
      attachmentsDir,
      file.name,
      Buffer.from(await file.arrayBuffer()),
    );

    // Record in DB
    attachmentQueries.insert.run(
      organizationId,
      documentPath,
      uniqueFilename,
      file.name,
      mimeType,
      file.size,
      user.userId,
    );

    const relPath = `org-${organizationId}/attachments/${uniqueFilename}`;
    return c.json({
      message: "Attachment uploaded",
      filename: uniqueFilename,
      originalName: file.name,
      path: relPath,
      mimeType,
      size: file.size,
    });
  },
);

// GET /api/attachments/list?documentPath=
attachmentsRouter.get(
  "/list",
  requirePermission("documents:read"),
  async (c) => {
    const user = c.get("user");
    const organizationId = user.currentOrgId;
    if (!organizationId)
      return c.json({ error: "No organization context" }, 400);

    const documentPath = c.req.query("documentPath");
    if (!documentPath)
      return c.json({ error: "documentPath is required" }, 400);

    const rows = attachmentQueries.listByDocument.all(
      organizationId,
      documentPath,
    );
    return c.json({ attachments: rows });
  },
);

// GET /api/attachments/file?path=org-{id}/attachments/{filename}
// Note: accepts ?token= in addition to Bearer (handled by the global middleware above)
attachmentsRouter.get(
  "/file",
  requirePermission("documents:read"),
  async (c) => {
    const user = c.get("user");

    const relPath = c.req.query("path") || "";
    if (!relPath) return c.json({ error: "path is required" }, 400);

    // Extract org ID from path (org-{id}/attachments/{filename}) rather than
    // relying on currentOrgId from the token. This lets any valid user token
    // access attachments from orgs the user is a member of, even if they have
    // since switched their active org (which issues a new token).
    const pathOrgMatch = relPath.match(/^org-(\d+)\/attachments\//);
    if (!pathOrgMatch) return c.json({ error: "Invalid path" }, 400);
    const organizationId = parseInt(pathOrgMatch[1], 10);

    // Verify the authenticated user is a member of this org
    const membership = memberQueries.findActiveMembership.get(
      organizationId,
      user.userId,
    );
    if (!membership) return c.json({ error: "Forbidden" }, 403);

    const absPath = resolveAttachmentPath(relPath, organizationId);
    if (!absPath) return c.json({ error: "Invalid path" }, 400);

    try {
      const filename = path.basename(absPath);
      const row = attachmentQueries.findByFilename.get(
        organizationId,
        filename,
      );
      const mimeType = normalizeMimeType(
        row?.mime_type || "application/octet-stream",
      );
      const disposition = isInlineAttachmentMime(mimeType)
        ? "inline"
        : "attachment";

      const content = await fs.readFile(absPath);

      return new Response(content, {
        headers: {
          "Content-Type": mimeType,
          "Content-Disposition": `${disposition}; filename="${filename}"`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, max-age=3600",
        },
      });
    } catch {
      return c.json({ error: "File not found" }, 404);
    }
  },
);

// DELETE /api/attachments/delete?path=org-{id}/attachments/{filename}
attachmentsRouter.delete(
  "/delete",
  requirePermission("documents:delete"),
  async (c) => {
    const user = c.get("user");
    const organizationId = user.currentOrgId;
    if (!organizationId)
      return c.json({ error: "No organization context" }, 400);

    const relPath = c.req.query("path") || "";
    if (!relPath) return c.json({ error: "path is required" }, 400);

    const absPath = resolveAttachmentPath(relPath, organizationId);
    if (!absPath) return c.json({ error: "Invalid path" }, 400);

    try {
      await fs.unlink(absPath);
    } catch {
      // File may already be gone — continue to clean up DB record
    }

    const filename = path.basename(absPath);
    attachmentQueries.deleteByFilename.run(organizationId, filename);

    return c.json({ message: "Attachment deleted" });
  },
);

export { attachmentsRouter };
