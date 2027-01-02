import {
  clearOfflineSession,
  forgetOfflineDocuments,
  offlineSessionKey,
  saveOfflineDocument,
} from "./offlineDocuments";

// Check if demo mode is enabled
const isDemoMode = import.meta.env.VITE_DEMO_MODE === "true";
const cacheDocuments = import.meta.env.VITE_OFFLINE_DOCUMENTS === "true";

// Dynamically construct API URL for separate frontend/backend ports
const getApiUrl = () => {
  if (typeof window === "undefined") {
    // Server-side (SSR): talk directly to the backend on localhost
    return `http://localhost:${process.env.BACKEND_INTERNAL_PORT || 3001}`;
  }

  // Desktop Electron mode: backend URL injected by the preload script via
  // contextBridge. This takes priority over all other URL resolution strategies.
  if ((window as any).__plumio__?.backendUrl) {
    return (window as any).__plumio__.backendUrl as string;
  }

  // Check for build-time env var first
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL;
  }

  // Client-side: use the same origin so the request goes through the frontend
  // server, which proxies /api/* to the backend internally.
  // This works whether the app is accessed directly on port 3000 or behind a
  // reverse proxy (e.g. Nginx Proxy Manager) on port 80/443 with no backend
  // port exposed.
  return window.location.origin;
};

const API_URL = getApiUrl();

function attachmentUrl(src: string): URL | undefined {
  try {
    const url = new URL(src, API_URL);
    if (url.pathname === "/api/attachments/file" && url.origin === new URL(API_URL).origin) {
      return url;
    }
  } catch {
    // A non-attachment link is handled by the editor's normal link controls.
  }
}

export function attachmentLinkForStorage(src: string): string {
  const url = attachmentUrl(src);
  if (!url) return src;
  url.searchParams.delete("token");
  return url.pathname + url.search;
}

export function attachmentLinkForAccess(src: string): string | undefined {
  const url = attachmentUrl(src);
  if (!url) return;
  const token = typeof localStorage === "undefined" ? null : localStorage.getItem("plumio_token");
  url.searchParams.delete("token");
  if (token) url.searchParams.set("token", token);
  return url.toString();
}

export interface Document {
  name: string;
  path: string;
  type: "file" | "folder";
  modified: string;
  created_at?: string;
  size: number;
  color?: string;
  favorite?: boolean;
  archived_at?: string;
  deleted_at?: string;
  sort_order?: number;
}

class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export class ApiClient {
  private token: string | null = null;

  constructor() {
    // Only access localStorage in browser environment (not during SSR)
    if (typeof window !== "undefined") {
      this.token = localStorage.getItem(offlineSessionKey);
    }
  }

  setToken(token: string) {
    this.token = token;
    if (typeof window !== "undefined") {
      const previous = localStorage.getItem(offlineSessionKey);
      localStorage.setItem(offlineSessionKey, token);
      if (cacheDocuments && previous && previous !== token) void clearOfflineSession(previous);
    }
  }

  clearToken() {
    this.token = null;
    if (typeof window !== "undefined") {
      const previous = localStorage.getItem(offlineSessionKey);
      localStorage.removeItem(offlineSessionKey);
      localStorage.removeItem("plumio_current_org");
      if (cacheDocuments && previous) void clearOfflineSession(previous);
    }
  }

  private decodeToken(): {
    userId: number;
    username: string;
    isAdmin: boolean;
  } | null {
    if (!this.token) return null;
    try {
      // JWT format: header.payload.signature
      const payload = this.token.split(".")[1];
      if (!payload) return null;

      // Decode base64url
      const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
      const decoded = JSON.parse(atob(base64));
      return decoded;
    } catch {
      return null;
    }
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
  ): Promise<T> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers["Authorization"] = `Bearer ${this.token}`;
    }

    const response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const error = await response
        .json()
        .catch(() => ({ error: "Request failed" }));
      throw new ApiRequestError(error.error || "Request failed", response.status);
    }

    return response.json();
  }

  // Auth
  async checkSetup() {
    return this.request<{ needsSetup: boolean }>("/api/auth/check-setup");
  }

  async logout() {
    if (this.token) {
      await this.request("/api/auth/logout", { method: "POST" });
    }
    this.clearToken();
  }

  async validateSession(): Promise<
    { valid: false } | { valid: true; theme: string }
  > {
    if (!this.token) return { valid: false };
    try {
      const result = await this.request<{
        valid: boolean;
        userId: number;
        username: string;
        theme: string;
      }>("/api/auth/validate");
      return { valid: true, theme: result.theme ?? "dark" };
    } catch (error) {
      if (error instanceof ApiRequestError && (error.status === 401 || error.status === 403)) {
        this.clearToken();
      }
      return { valid: false };
    }
  }

  async setup(username: string, email: string, password: string) {
    return this.request("/api/auth/setup", {
      method: "POST",
      body: JSON.stringify({ username, email, password }),
    });
  }

  async register(username: string, email: string, password: string) {
    return this.request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, email, password }),
    });
  }

  async login(username: string, password: string) {
    const result = await this.request<{
      token: string;
      username: string;
      isAdmin?: boolean;
      theme: string;
      currentOrganization: {
        id: number;
        name: string;
        slug: string;
        role: string;
      };
    }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    this.setToken(result.token);

    // Store current organization in localStorage
    if (typeof window !== "undefined") {
      localStorage.setItem(
        "plumio_current_org",
        JSON.stringify(result.currentOrganization),
      );
    }

    return result;
  }

  async changePassword(currentPassword: string, newPassword: string) {
    return this.request<{ message: string }>("/api/auth/change-password", {
      method: "PUT",
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  }

  async updatePreferences(prefs: { theme: string }) {
    return this.request<{ message: string }>("/api/auth/preferences", {
      method: "PUT",
      body: JSON.stringify(prefs),
    });
  }

  async forgotPassword(email: string) {
    return this.request<{ message: string }>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  }

  async resetPassword(token: string, newPassword: string) {
    return this.request<{ message: string }>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, newPassword }),
    });
  }

  async getCurrentOrganization(): Promise<{
    id: number;
    name: string;
    slug: string;
    role: string;
  } | null> {
    if (typeof window !== "undefined") {
      const orgStr = localStorage.getItem("plumio_current_org");
      if (orgStr) {
        try {
          return JSON.parse(orgStr);
        } catch {
          return null;
        }
      }
    }
    return null;
  }

  isAdmin(): boolean {
    const decoded = this.decodeToken();
    return decoded?.isAdmin ?? false;
  }

  async isOrgAdmin(): Promise<boolean> {
    const org = await this.getCurrentOrganization();
    if (!org) return false;

    try {
      // Fetch role from backend to ensure it's not tampered with
      const data = await this.request<{ role: string }>(
        `/api/organizations/${org.id}/role`,
      );

      // Update localStorage with server-validated role
      const updatedOrg = { ...org, role: data.role };
      localStorage.setItem("plumio_current_org", JSON.stringify(updatedOrg));

      return data.role === "admin";
    } catch (error) {
      console.error("Error verifying admin status:", error);
      return false;
    }
  }

  // Synchronous version for immediate UI checks (uses cached value from localStorage)
  // WARNING: This should only be used for UI display, not authorization decisions
  async isOrgAdminCached(): Promise<boolean> {
    const org = await this.getCurrentOrganization();
    return org?.role === "admin";
  }

  async getUsername(): Promise<string | null> {
    const decoded = this.decodeToken();
    return decoded?.username ?? null;
  }

  async getEmail(): Promise<string | null> {
    try {
      const result = await this.request<{ email: string }>("/api/auth/profile");
      return result.email;
    } catch {
      return null;
    }
  }

  async requestEmailChange(newEmail: string) {
    return this.request<{ message: string }>("/api/auth/request-email-change", {
      method: "POST",
      body: JSON.stringify({ newEmail }),
    });
  }

  async confirmEmailChange(token: string) {
    return this.request<{ message: string }>("/api/auth/confirm-email-change", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  }

  async updateUsername(username: string) {
    const result = await this.request<{ message: string; token: string }>(
      "/api/auth/profile",
      {
        method: "PUT",
        body: JSON.stringify({ username }),
      },
    );
    // Store the new token so the updated username is reflected immediately
    this.setToken(result.token);
    return result;
  }

  async getCurrentUserId(): Promise<number | null> {
    const decoded = this.decodeToken();
    return decoded?.userId ?? null;
  }

  // Organizations
  async listOrganizations() {
    return this.request<{
      organizations: Array<{
        id: number;
        name: string;
        slug: string;
        role: string;
        createdAt: string;
      }>;
    }>("/api/organizations");
  }

  async getOrganization(orgId: number) {
    return this.request<{
      organization: {
        id: number;
        name: string;
        slug: string;
        role: string;
        createdAt: string;
        discoverable: number;
        autoAccept: number;
      };
    }>(`/api/organizations/${orgId}`);
  }

  async switchOrganization(orgId: number) {
    const result = await this.request<{
      message: string;
      organizationId: number;
      token: string;
      organization: {
        id: number;
        name: string;
        slug: string;
        role: string;
      };
    }>(`/api/organizations/${orgId}/switch`, {
      method: "POST",
    });

    // Update token with new JWT
    this.setToken(result.token);

    // Update localStorage with new organization
    if (typeof window !== "undefined") {
      localStorage.setItem(
        "plumio_current_org",
        JSON.stringify(result.organization),
      );
    }

    return result;
  }

  async updateOrganization(orgId: number, name: string, slug: string) {
    return this.request(`/api/organizations/${orgId}`, {
      method: "PUT",
      body: JSON.stringify({ name, slug }),
    });
  }

  async updateOrgSettings(
    orgId: number,
    discoverable: boolean,
    autoAccept: boolean,
  ) {
    return this.request(`/api/organizations/${orgId}`, {
      method: "PUT",
      body: JSON.stringify({ discoverable, auto_accept: autoAccept }),
    });
  }

  async listOrgMembers(orgId: number) {
    return this.request<{
      members: Array<{
        id: number;
        username: string;
        email: string;
        role: string;
        joinedAt: string;
        isBanned: boolean;
        isOwner: boolean;
      }>;
    }>(`/api/organizations/${orgId}/members`);
  }

  async addOrgMember(orgId: number, username: string, role: string = "member") {
    return this.request(`/api/organizations/${orgId}/members`, {
      method: "POST",
      body: JSON.stringify({ username, role }),
    });
  }

  async updateOrgMemberRole(orgId: number, userId: number, role: string) {
    return this.request(`/api/organizations/${orgId}/members/${userId}`, {
      method: "PUT",
      body: JSON.stringify({ role }),
    });
  }

  async removeOrgMember(orgId: number, userId: number) {
    return this.request(`/api/organizations/${orgId}/members/${userId}`, {
      method: "DELETE",
    });
  }

  async banOrgMember(orgId: number, userId: number, isBanned: boolean) {
    return this.request(`/api/organizations/${orgId}/members/${userId}/ban`, {
      method: "PUT",
      body: JSON.stringify({ isBanned }),
    });
  }

  // Join Requests
  async getMyMemberships() {
    return this.request<{ orgIds: number[] }>(
      "/api/organizations/my-memberships",
    );
  }

  async listDiscoverableOrgs() {
    return this.request<{
      organizations: Array<{
        id: number;
        name: string;
        slug: string;
      }>;
    }>("/api/join-requests/discoverable-orgs");
  }

  async createJoinRequest(organizationId: number, message?: string) {
    return this.request<{ message: string; autoAccepted?: boolean }>(
      "/api/join-requests",
      {
        method: "POST",
        body: JSON.stringify({ organizationId, message }),
      },
    );
  }

  async listMyJoinRequests() {
    return this.request<{
      requests: Array<{
        id: number;
        organization_id: number;
        status: "pending" | "accepted" | "rejected";
        message: string | null;
        org_name: string;
        org_slug: string;
        created_at: string;
        updated_at: string;
      }>;
    }>("/api/join-requests/mine");
  }

  async listOrgJoinRequests(orgId: number) {
    return this.request<{
      requests: Array<{
        id: number;
        organization_id: number;
        user_id: number;
        status: string;
        message: string | null;
        username: string;
        email: string;
        created_at: string;
      }>;
    }>(`/api/join-requests/org/${orgId}`);
  }

  async acceptJoinRequest(requestId: number) {
    return this.request<{ message: string }>(
      `/api/join-requests/${requestId}/accept`,
      { method: "PUT" },
    );
  }

  async rejectJoinRequest(requestId: number) {
    return this.request<{ message: string }>(
      `/api/join-requests/${requestId}/reject`,
      { method: "PUT" },
    );
  }

  async cancelJoinRequest(requestId: number) {
    return this.request<{ message: string }>(
      `/api/join-requests/${requestId}`,
      { method: "DELETE" },
    );
  }

  // Notifications
  async listNotifications(page: number = 1, limit: number = 20) {
    return this.request<{
      notifications: Array<{
        id: number;
        type: string;
        title: string;
        message: string | null;
        metadata: string | null;
        read: number;
        created_at: string;
      }>;
      page: number;
      limit: number;
    }>(`/api/notifications?page=${page}&limit=${limit}`);
  }

  async getUnreadNotificationCount() {
    return this.request<{ count: number }>("/api/notifications/unread-count");
  }

  async markNotificationRead(id: number) {
    return this.request(`/api/notifications/${id}/read`, { method: "PUT" });
  }

  async markAllNotificationsRead() {
    return this.request("/api/notifications/read-all", { method: "PUT" });
  }

  async deleteNotification(id: number) {
    return this.request(`/api/notifications/${id}`, { method: "DELETE" });
  }

  // Admin - User Management (Global Admin)
  async listUsers() {
    return this.request<{
      users: Array<{
        id: number;
        username: string;
        email: string;
        createdAt: string;
        isAdmin: boolean;
        isBanned: boolean;
      }>;
    }>("/api/auth/admin/users");
  }

  async createUser(
    username: string,
    email: string,
    password: string,
    isAdmin: boolean = false,
  ) {
    return this.request("/api/auth/admin/users", {
      method: "POST",
      body: JSON.stringify({ username, email, password, isAdmin }),
    });
  }

  async updateUserAdminStatus(userId: number, isAdmin: boolean) {
    return this.request(`/api/auth/admin/users/${userId}`, {
      method: "PUT",
      body: JSON.stringify({ isAdmin }),
    });
  }

  async deleteUser(userId: number) {
    return this.request(`/api/auth/admin/users/${userId}`, {
      method: "DELETE",
    });
  }

  async banUser(userId: number, isBanned: boolean) {
    return this.request(`/api/auth/admin/users/${userId}/ban`, {
      method: "PUT",
      body: JSON.stringify({ isBanned }),
    });
  }

  async adminListAllOrgs() {
    return this.request<{
      organizations: Array<{
        id: number;
        name: string;
        slug: string;
        createdAt: string;
      }>;
    }>("/api/auth/admin/organizations");
  }

  async adminGetUserOrgs(userId: number) {
    return this.request<{
      organizations: Array<{
        orgId: number;
        orgName: string;
        orgSlug: string;
        role: string;
        joinedAt: string;
        isOwner: boolean;
      }>;
    }>(`/api/auth/admin/users/${userId}/organizations`);
  }

  async adminAddUserToOrg(
    userId: number,
    orgId: number,
    role: string = "member",
  ) {
    return this.request(`/api/auth/admin/users/${userId}/organizations`, {
      method: "POST",
      body: JSON.stringify({ orgId, role }),
    });
  }

  async adminUpdateUserOrgRole(userId: number, orgId: number, role: string) {
    return this.request(
      `/api/auth/admin/users/${userId}/organizations/${orgId}`,
      {
        method: "PUT",
        body: JSON.stringify({ role }),
      },
    );
  }

  async adminRemoveUserFromOrg(userId: number, orgId: number) {
    return this.request(
      `/api/auth/admin/users/${userId}/organizations/${orgId}`,
      {
        method: "DELETE",
      },
    );
  }

  // App Config
  async getConfig() {
    return this.request<Record<string, boolean | string>>("/api/config");
  }

  async getAdminSettings() {
    return this.request<{ settings: Record<string, string> }>(
      "/api/auth/admin/settings",
    );
  }

  async updateAdminSetting(key: string, value: string) {
    return this.request("/api/auth/admin/settings", {
      method: "PUT",
      body: JSON.stringify({ key, value }),
    });
  }

  // Documents
  async listDocuments(path = "/") {
    return this.request<{ items: Document[] }>(
      `/api/documents/list?path=${encodeURIComponent(path)}`,
    );
  }

  async listAllDocuments() {
    return this.request<{ items: Document[] }>(
      `/api/documents/list?path=/&recursive=true`,
    );
  }

  async getDocument(
    path: string,
    { signal, rememberForOffline = false }: { signal?: AbortSignal; rememberForOffline?: boolean } = {},
  ) {
    const token = this.token;
    // SolidStart's older worker cached document responses by URL. Wait for the
    // Solid 2 worker during an upgrade before saving an authenticated snapshot.
    const controller = cacheDocuments && typeof navigator !== "undefined"
      ? navigator.serviceWorker?.controller
      : undefined;
    const canCache = cacheDocuments && rememberForOffline &&
      (!controller || new URL(controller.scriptURL).pathname === "/sw.js");
    try {
      const document = await this.request<{ content: string; path: string }>(
        `/api/documents/content?path=${encodeURIComponent(path)}`,
        { signal, cache: cacheDocuments ? "no-store" : undefined },
      );
      if (canCache && token && !signal?.aborted) {
        await saveOfflineDocument(token, document.path, document.content);
      }
      return document;
    } catch (error) {
      if (cacheDocuments && token && error instanceof ApiRequestError &&
        (error.status === 401 || error.status === 403 || error.status === 404)) {
        await forgetOfflineDocuments(token, [path]);
      }
      throw error;
    }
  }

  async saveDocument(
    path: string,
    content: string,
    isNew: boolean = false,
    folder?: string,
    name?: string,
  ) {
    const token = this.token;
    const result = await this.request<{ message: string; path: string }>(
      "/api/documents/save",
      {
        method: "POST",
        body: JSON.stringify({
          path: path || undefined,
          content,
          isNew,
          folder,
          name,
        }),
      },
    );
    if (cacheDocuments && token && !isNew) {
      await saveOfflineDocument(token, result.path, content);
    }
    return result;
  }

  private async invalidateOfflineAfter<T>(request: Promise<T>, paths: string[] | ((result: T) => string[])) {
    const token = this.token;
    const result = await request;
    if (cacheDocuments && token) {
      const affected = typeof paths === "function" ? paths(result) : paths;
      if (affected.length) await forgetOfflineDocuments(token, affected);
    }
    return result;
  }

  async createFolder(path: string, folder?: string, name?: string) {
    return this.request("/api/documents/folder", {
      method: "POST",
      body: JSON.stringify({ path: path || undefined, folder, name }),
    });
  }

  async deleteItem(path: string) {
    return this.invalidateOfflineAfter(this.request(
      "/api/documents/delete?path=" + encodeURIComponent(path),
      {
        method: "DELETE",
      },
    ), [path]);
  }

  async bulkDeleteItems(paths: string[]) {
    return this.invalidateOfflineAfter(this.request<{ message: string; deleted: number }>(
      "/api/documents/delete-bulk",
      {
        method: "DELETE",
        body: JSON.stringify({ paths }),
      },
    ), paths);
  }

  async renameItem(oldPath: string, newName: string) {
    return this.invalidateOfflineAfter(this.request<{ message: string; newPath: string }>(
      "/api/documents/rename",
      {
        method: "POST",
        body: JSON.stringify({ oldPath, newName }),
      },
    ), ({ newPath }) => newPath === oldPath ? [] : [oldPath]);
  }

  async moveItem(sourcePath: string, destinationFolder: string) {
    return this.invalidateOfflineAfter(this.request<{ message: string; newPath: string }>(
      "/api/documents/move",
      {
        method: "POST",
        body: JSON.stringify({ sourcePath, destinationFolder }),
      },
    ), ({ newPath }) => newPath === sourcePath ? [] : [sourcePath]);
  }

  async moveCrossOrg(
    sourcePath: string,
    targetOrgId: number,
    keepSource = false,
  ) {
    return this.invalidateOfflineAfter(this.request<{
      message: string;
      newPath: string;
      targetOrgId: number;
    }>("/api/documents/move-cross-org", {
      method: "POST",
      body: JSON.stringify({ sourcePath, targetOrgId, keepSource }),
    }), keepSource ? [] : [sourcePath]);
  }

  async reorderItem(
    sourcePath: string,
    targetPath: string,
    operation: "reorder-before" | "reorder-after" | "make-child",
  ) {
    return this.invalidateOfflineAfter(this.request<{ message: string; newPath?: string }>(
      "/api/documents/reorder",
      {
        method: "POST",
        body: JSON.stringify({ sourcePath, targetPath, operation }),
      },
    ), ({ newPath }) => newPath && newPath !== sourcePath ? [sourcePath] : []);
  }

  async setItemColor(path: string, color: string | null) {
    return this.request("/api/documents/color", {
      method: "POST",
      body: JSON.stringify({ path, color }),
    });
  }

  downloadDocumentAsMarkdown(filename: string, content: string) {
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename.endsWith(".md") ? filename : `${filename}.md`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  }

  async downloadDocumentAsPdf(filename: string, content: string) {
    const [
      { marked },
      { default: mermaid },
      { default: katex },
      { default: DOMPurify },
      Prism,
    ] = await Promise.all([
      import("marked"),
      import("mermaid"),
      import("katex"),
      import("dompurify"),
      import("prismjs").then(async (m) => {
        // Load common language grammars
        await Promise.allSettled([
          import("prismjs/components/prism-javascript" as string),
          import("prismjs/components/prism-typescript" as string),
          import("prismjs/components/prism-jsx" as string),
          import("prismjs/components/prism-tsx" as string),
          import("prismjs/components/prism-css" as string),
          import("prismjs/components/prism-json" as string),
          import("prismjs/components/prism-bash" as string),
          import("prismjs/components/prism-python" as string),
          import("prismjs/components/prism-rust" as string),
          import("prismjs/components/prism-go" as string),
          import("prismjs/components/prism-sql" as string),
          import("prismjs/components/prism-yaml" as string),
          import("prismjs/components/prism-markdown" as string),
          import("prismjs/components/prism-java" as string),
          import("prismjs/components/prism-c" as string),
          import("prismjs/components/prism-cpp" as string),
        ]);
        return m.default;
      }),
    ]);

    let html = await marked.parse(content);
    const runId = Date.now().toString(36);

    // Render mermaid code blocks to inline SVG.
    // marked outputs: <pre><code class="language-mermaid">...html-encoded source...</code></pre>
    const decodeHtml = (s: string) =>
      s
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");

    const mermaidRe =
      /<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/gi;
    const mermaidMatches = [...html.matchAll(mermaidRe)];

    if (mermaidMatches.length > 0) {
      mermaid.initialize({
        startOnLoad: false,
        theme: "default",
        suppressErrorRendering: true,
        htmlLabels: false,
        flowchart: { htmlLabels: false, useMaxWidth: false },
        sequence: { useMaxWidth: false },
        er: { useMaxWidth: false },
      });

      const svgs = await Promise.all(
        mermaidMatches.map(async (m, i) => {
          try {
            const source = decodeHtml(m[1]).trim();
            const { svg } = await mermaid.render(
              `mermaid-pdf-${runId}-${i}`,
              source,
            );
            return svg as string;
          } catch {
            return null;
          }
        }),
      );

      // Replace from end to start so earlier indices stay valid.
      for (let i = mermaidMatches.length - 1; i >= 0; i--) {
        const m = mermaidMatches[i];
        const svg = svgs[i];
        const replacement = svg
          ? `<div class="mermaid-diagram">${svg}</div>`
          : m[0];
        html =
          html.slice(0, m.index!) +
          replacement +
          html.slice(m.index! + m[0].length);
      }
    }

    // Render sketch code blocks to inline SVG for PDF output.
    const sketchRe =
      /<pre><code class="language-sketch">([\s\S]*?)<\/code><\/pre>/gi;
    const sketchMatches = [...html.matchAll(sketchRe)];

    if (sketchMatches.length > 0) {
      const { getStroke: getSketchStroke } = await import("perfect-freehand");

      const getSvgPathFromSketchStroke = (stroke: number[][]): string => {
        if (!stroke.length) return "";
        const [first] = stroke;
        let d = `M ${first[0].toFixed(2)} ${first[1].toFixed(2)} `;
        for (let i = 1; i < stroke.length - 1; i++) {
          const [x0, y0] = stroke[i];
          const [x1, y1] = stroke[i + 1];
          d += `Q ${x0.toFixed(2)} ${y0.toFixed(2)} ${((x0 + x1) / 2).toFixed(2)} ${((y0 + y1) / 2).toFixed(2)} `;
        }
        d += "Z";
        return d;
      };

      for (let i = sketchMatches.length - 1; i >= 0; i--) {
        const m = sketchMatches[i];
        let sketchData: {
          strokes: {
            color: string;
            size: number;
            opacity: number;
            points: [number, number, number][];
          }[];
        } = { strokes: [] };
        try {
          const decoded = decodeHtml(m[1]).trim();
          if (decoded) sketchData = JSON.parse(decoded);
        } catch {
          // leave empty
        }

        const pathEls = sketchData.strokes
          .map((s) => {
            const outline = getSketchStroke(s.points, {
              size: s.size,
              thinning: 0.5,
              smoothing: 0.5,
              streamline: 0.5,
            });
            const d = getSvgPathFromSketchStroke(outline);
            return `<path d="${d}" fill="${s.color}" opacity="${s.opacity ?? 1}" />`;
          })
          .join("\n");

        const svgString = `<svg viewBox="0 0 1600 600" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;border-radius:6px;background:#1e1e1e;">
  <rect width="1600" height="600" fill="#1e1e1e" />
  ${pathEls}
</svg>`;

        const replacement = `<div class="sketch-diagram">${svgString}</div>`;
        html =
          html.slice(0, m.index!) +
          replacement +
          html.slice(m.index! + m[0].length);
      }
    }

    // Syntax-highlight fenced code blocks using Prism.
    // marked outputs: <pre><code class="language-{lang}">...html-encoded...</code></pre>
    html = html.replace(
      /<pre><code class="language-([^"]+)">([\/\s\S]*?)<\/code><\/pre>/gi,
      (match, lang, encodedCode) => {
        if (lang === "mermaid") return match; // already handled above
        if (lang === "sketch") return match; // already handled above
        const grammar =
          Prism.languages[lang] || Prism.languages[lang.toLowerCase()];
        if (!grammar) return match;
        const code = decodeHtml(encodedCode);
        const highlighted = Prism.highlight(code, grammar, lang);
        return `<pre class="language-${lang}"><code class="language-${lang}">${highlighted}</code></pre>`;
      },
    );

    // Helper: detect whether a src points to a PDF attachment
    const isPdfSrc = (src: string) => {
      const pathPart = src.split("?")[0].split("#")[0];
      if (/\.pdf$/i.test(pathPart)) return true;
      try {
        const u = new URL(src, window.location.href);
        return /\.pdf$/i.test((u.searchParams.get("path") || "").split("?")[0]);
      } catch {
        return false;
      }
    };

    // Inline images: fetch API attachment images and replace with base64 data URLs
    // so they work correctly when the HTML is opened as a blob URL.
    // PDF attachments are rendered page-by-page via PDF.js into PNG data URLs.
    const imgRe =
      /<img([^>]*?)src="([^"]*\/api\/attachments\/file[^"]*)"([^>]*?)>/gi;
    const imgMatches = [...html.matchAll(imgRe)];
    if (imgMatches.length > 0) {
      const pdfjsLib = await import("pdfjs-dist");
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).href;

      await Promise.all(
        imgMatches.map(async (m) => {
          try {
            const src = m[2];
            const urlObj = attachmentUrl(src);
            if (!urlObj) return;
            urlObj.searchParams.delete("token");
            const resp = await fetch(urlObj.toString(), {
              headers: { Authorization: `Bearer ${this.token}` },
            });
            if (!resp.ok) return;
            const buffer = await resp.arrayBuffer();

            if (isPdfSrc(src)) {
              // Render every page to PNG and replace the <img> with a stack of images
              const pdfDoc = await pdfjsLib.getDocument({ data: buffer })
                .promise;
              const pageImgs: string[] = [];
              for (let p = 1; p <= pdfDoc.numPages; p++) {
                const page = await pdfDoc.getPage(p);
                const viewport = page.getViewport({ scale: 2 }); // 2× for print quality
                const canvas = document.createElement("canvas");
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                await page.render({
                  canvasContext: canvas.getContext("2d")!,
                  viewport,
                  canvas,
                }).promise;
                pageImgs.push(canvas.toDataURL("image/png"));
              }
              const replacement = pageImgs
                .map(
                  (dataUrl, i) =>
                    `<img src="${dataUrl}" alt="PDF page ${i + 1}" style="max-width:100%;display:block;margin:0 0 8px;" />`,
                )
                .join("\n");
              html = html.replace(m[0], replacement);
            } else {
              const mimeType = resp.headers.get("content-type") || "image/png";
              const base64 = btoa(
                String.fromCharCode(...new Uint8Array(buffer)),
              );
              const dataUrl = `data:${mimeType};base64,${base64}`;
              html = html.replace(m[0], m[0].replace(m[2], dataUrl));
            }
          } catch {
            // leave original src if fetch fails
          }
        }),
      );
    }

    // Render math with KaTeX MathML output (no CSS needed, natively supported in modern browsers).
    // Split on <pre>/<code> segments first so math inside code blocks is left untouched.
    const finalHtml = html
      .split(/(<pre\b[^>]*>[\s\S]*?<\/pre>|<code\b[^>]*>[^<]*<\/code>)/i)
      .map((seg, i) => {
        if (i % 2 === 1) return seg;
        seg = seg.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) =>
          katex.renderToString(math.trim(), {
            displayMode: true,
            throwOnError: false,
            output: "mathml",
          }),
        );
        seg = seg.replace(/\$([^\n$]+?)\$/g, (_, math) =>
          katex.renderToString(math.trim(), {
            displayMode: false,
            throwOnError: false,
            output: "mathml",
          }),
        );
        return seg;
      })
      .join("");

    const safeHtml = DOMPurify.sanitize(finalHtml);
    const title = filename
      .replace(/\.md$/, "")
      .replace(/[&<>"']/g, (char) => {
        const entities: Record<string, string> = {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        };
        return entities[char];
      });
    const scriptNonce = crypto.randomUUID();
    const htmlDocument = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${scriptNonce}'; img-src data: blob: *;" />
  <title>${title}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 15px;
      line-height: 1.7;
      color: #1a1a1a;
      max-width: 800px;
      margin: 0 auto;
      padding: 40px 32px;
    }
    h1, h2, h3, h4, h5, h6 {
      font-weight: 700;
      line-height: 1.3;
      margin: 1.5em 0 0.5em;
    }
    h1 { font-size: 2em; border-bottom: 2px solid #e5e7eb; padding-bottom: 0.3em; }
    h2 { font-size: 1.5em; border-bottom: 1px solid #e5e7eb; padding-bottom: 0.2em; }
    h3 { font-size: 1.25em; }
    p { margin: 0 0 1em; }
    a { color: #2563eb; text-decoration: underline; }
    code {
      font-family: "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace;
      font-size: 0.875em;
      background: #f3f4f6;
      padding: 0.15em 0.4em;
      border-radius: 3px;
    }
    pre {
      background: #f3f4f6;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 1em 1.25em;
      overflow-x: auto;
      margin: 1em 0;
    }
    pre code { background: none; padding: 0; font-size: 0.875em; }
    blockquote {
      border-left: 4px solid #d1d5db;
      margin: 1em 0;
      padding: 0.5em 1em;
      color: #6b7280;
    }
    blockquote p { margin: 0; }
    table { border-collapse: collapse; width: 100%; margin: 1em 0; }
    th, td { border: 1px solid #d1d5db; padding: 0.5em 0.75em; text-align: left; }
    th { background: #f9fafb; font-weight: 600; }
    img { max-width: 100%; height: auto; }
    hr { border: none; border-top: 1px solid #e5e7eb; margin: 2em 0; }
    ul, ol { padding-left: 1.5em; margin: 0 0 1em; }
    li { margin: 0.25em 0; }
    .mermaid-diagram { text-align: center; margin: 1.5em 0; }
    .mermaid-diagram svg { max-width: 100%; height: auto; }
    .sketch-diagram { margin: 1.5em 0; page-break-inside: avoid; }
    .sketch-diagram svg { max-width: 100%; height: auto; border-radius: 6px; }
    math { font-size: 1.1em; }
    /* Prism default theme */
    code[class*=language-],pre[class*=language-]{color:#000;background:0 0;text-shadow:0 1px #fff;font-family:Consolas,Monaco,'Andale Mono','Ubuntu Mono',monospace;font-size:1em;text-align:left;white-space:pre;word-spacing:normal;word-break:normal;word-wrap:normal;line-height:1.5;-moz-tab-size:4;-o-tab-size:4;tab-size:4;-webkit-hyphens:none;-moz-hyphens:none;-ms-hyphens:none;hyphens:none}
    pre[class*=language-]{padding:1em;margin:.5em 0;overflow:auto}:not(pre)>code[class*=language-],pre[class*=language-]{background:#f5f2f0}:not(pre)>code[class*=language-]{padding:.1em;border-radius:.3em;white-space:normal}.token.cdata,.token.comment,.token.doctype,.token.prolog{color:#708090}.token.punctuation{color:#999}.token.namespace{opacity:.7}.token.boolean,.token.constant,.token.deleted,.token.number,.token.property,.token.symbol,.token.tag{color:#905}.token.attr-name,.token.builtin,.token.char,.token.inserted,.token.selector,.token.string{color:#690}.language-css .token.string,.style .token.string,.token.entity,.token.operator,.token.url{color:#9a6e3a;background:hsla(0,0%,100%,.5)}.token.atrule,.token.attr-value,.token.keyword{color:#07a}.token.class-name,.token.function{color:#dd4a68}.token.important,.token.regex,.token.variable{color:#e90}.token.bold,.token.important{font-weight:700}.token.italic{font-style:italic}.token.entity{cursor:help}
    @page { margin: 0; }
    @media print {
      body { padding: 10mm 12mm; }
      a { color: #1a1a1a; }
      pre { white-space: pre-wrap; word-break: break-word; }
    }
  </style>
<script nonce="${scriptNonce}">window.onload = function() { window.print(); };</script>
</head>
<body>${safeHtml}</body>
</html>`;

    const blob = new Blob([htmlDocument], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async exportDocuments() {
    const response = await fetch(`${API_URL}/api/documents/export`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
      },
    });

    if (!response.ok) {
      throw new Error("Export failed");
    }

    // Download the file
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `plumio-export-${new Date().toISOString().slice(0, 10)}.tar.gz`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  }

  async exportDocumentsPlain() {
    const response = await fetch(`${API_URL}/api/documents/export-plain`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
      },
    });

    if (!response.ok) {
      throw new Error("Export failed");
    }

    // Download the file
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `plumio-export-plain-${new Date().toISOString().slice(0, 10)}.tar.gz`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  }

  async importDocuments(file: File) {
    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch(`${API_URL}/api/documents/import`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
      },
      body: formData,
    });

    if (!response.ok) {
      throw new Error("Import failed");
    }

    return response.json();
  }

  async archiveDocument(path: string) {
    return this.invalidateOfflineAfter(this.request("/api/documents/archive", {
      method: "POST",
      body: JSON.stringify({ path }),
    }), [path]);
  }

  async unarchiveDocument(path: string) {
    return this.request("/api/documents/unarchive", {
      method: "POST",
      body: JSON.stringify({ path }),
    });
  }

  async listArchivedDocuments() {
    return this.request<{ items: Document[] }>("/api/documents/archived");
  }

  async permanentlyDeleteDocument(path: string) {
    return this.request("/api/documents/archive/delete", {
      method: "POST",
      body: JSON.stringify({ path }),
    });
  }

  async listDeletedDocuments() {
    return this.request<{ items: Document[] }>("/api/documents/deleted");
  }

  async restoreDeletedDocument(path: string) {
    return this.request("/api/documents/deleted/restore", {
      method: "POST",
      body: JSON.stringify({ path }),
    });
  }

  async permanentlyDeleteFromTrash(path: string) {
    return this.request("/api/documents/deleted/permanent", {
      method: "POST",
      body: JSON.stringify({ path }),
    });
  }

  async toggleFavorite(path: string, favorite: boolean) {
    return this.request("/api/documents/favorite", {
      method: "POST",
      body: JSON.stringify({ path, favorite }),
    });
  }

  async duplicateItem(path: string) {
    return this.request<{ message: string; newPath: string }>(
      "/api/documents/duplicate",
      {
        method: "POST",
        body: JSON.stringify({ path }),
      },
    );
  }

  async searchDocuments(query: string) {
    return this.request<{
      results: Array<{
        path: string;
        title: string;
        color: string | null;
        modified: string;
        size: number;
        snippet: string;
      }>;
    }>(`/api/documents/search?q=${encodeURIComponent(query)}`);
  }

  // Attachments
  async uploadAttachment(documentPath: string, file: File) {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("documentPath", documentPath);

    const response = await fetch(`${API_URL}/api/attachments/upload`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const err = await response
        .json()
        .catch(() => ({ error: "Upload failed" }));
      throw new Error(err.error || "Upload failed");
    }

    return response.json() as Promise<{
      message: string;
      filename: string;
      originalName: string;
      path: string;
      mimeType: string;
      size: number;
    }>;
  }

  async listAttachments(documentPath: string) {
    return this.request<{
      attachments: Array<{
        id: number;
        organization_id: number;
        document_path: string;
        filename: string;
        original_name: string;
        mime_type: string;
        size: number;
        uploaded_at: string;
        path: string;
      }>;
    }>(
      `/api/attachments/list?documentPath=${encodeURIComponent(documentPath)}`,
    );
  }

  async deleteAttachment(attachmentPath: string) {
    const response = await fetch(
      `${API_URL}/api/attachments/delete?path=${encodeURIComponent(attachmentPath)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${this.token}` },
      },
    );
    if (!response.ok) {
      throw new Error("Failed to delete attachment");
    }
    return response.json();
  }

  getAttachmentUrl(attachmentPath: string): string {
    return `${API_URL}/api/attachments/file?path=${encodeURIComponent(attachmentPath)}&token=${this.token}`;
  }

  async checkVersion(): Promise<{
    updateAvailable: boolean;
    currentVersion: string;
    latestVersion: string | null;
    releaseUrl: string | null;
  }> {
    const currentVersion = (import.meta.env.VITE_APP_VERSION as string) ?? "";
    const result = await this.request<{
      latestVersion: string | null;
      releaseUrl: string | null;
    }>("/api/version/check");

    const isNewer = (latest: string, current: string): boolean => {
      const parse = (v: string) => v.replace(/^v/, "").split(".").map(Number);
      const [lM, lm, lp] = parse(latest);
      const [cM, cm, cp] = parse(current);
      return (
        lM > cM || (lM === cM && lm > cm) || (lM === cM && lm === cm && lp > cp)
      );
    };

    return {
      updateAvailable: result.latestVersion
        ? isNewer(result.latestVersion, currentVersion)
        : false,
      currentVersion,
      latestVersion: result.latestVersion,
      releaseUrl: result.releaseUrl,
    };
  }

  // Tags
  async listTags() {
    return this.request<{
      tags: Array<{
        id: number;
        name: string;
        color: string | null;
        description: string | null;
        created_at: string;
        updated_at: string;
        document_count: number;
      }>;
    }>("/api/tags");
  }

  async createTag(
    name: string,
    color?: string | null,
    description?: string | null,
  ) {
    return this.request<{
      tag: {
        id: number;
        name: string;
        color: string | null;
        description: string | null;
      };
    }>("/api/tags", {
      method: "POST",
      body: JSON.stringify({ name, color, description }),
    });
  }

  async updateTag(
    id: number,
    data: { name?: string; color?: string | null; description?: string | null },
  ) {
    return this.request<{
      tag: {
        id: number;
        name: string;
        color: string | null;
        description: string | null;
      };
    }>(`/api/tags/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async deleteTag(id: number) {
    return this.request(`/api/tags/${id}`, { method: "DELETE" });
  }

  async getDocumentTags(path: string) {
    return this.request<{
      tags: Array<{ id: number; name: string; color: string | null }>;
    }>(`/api/tags/document?path=${encodeURIComponent(path)}`);
  }

  async setDocumentTags(path: string, tagIds: number[]) {
    return this.request<{
      tags: Array<{ id: number; name: string; color: string | null }>;
    }>("/api/tags/document", {
      method: "POST",
      body: JSON.stringify({ path, tagIds }),
    });
  }

  async bulkTag(
    documentPaths: string[],
    tagId: number,
    action: "add" | "remove",
  ) {
    return this.request<{ message: string }>("/api/tags/bulk", {
      method: "POST",
      body: JSON.stringify({ documentPaths, tagId, action }),
    });
  }

  async getTagMappings() {
    return this.request<{ mappings: Record<string, number[]> }>(
      "/api/tags/mappings",
    );
  }

  // Webhooks
  async listWebhooks() {
    return this.request<{
      webhooks: Array<{
        id: number;
        org_id: number;
        name: string;
        url: string;
        events: string[];
        active: number;
        created_at: string;
        created_by: number;
      }>;
    }>("/api/webhooks");
  }

  async createWebhook(data: {
    name: string;
    url: string;
    secret: string;
    events: string[];
  }) {
    return this.request<{
      webhook: {
        id: number;
        org_id: number;
        name: string;
        url: string;
        events: string[];
        active: number;
        created_at: string;
        created_by: number;
      };
    }>("/api/webhooks", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateWebhook(
    id: number,
    data: {
      name?: string;
      url?: string;
      secret?: string;
      events?: string[];
      active?: boolean;
    },
  ) {
    return this.request<{
      webhook: {
        id: number;
        org_id: number;
        name: string;
        url: string;
        events: string[];
        active: number;
        created_at: string;
        created_by: number;
      };
    }>(`/api/webhooks/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async deleteWebhook(id: number) {
    return this.request(`/api/webhooks/${id}`, { method: "DELETE" });
  }

  async getWebhookDeliveries(id: number, page = 1, limit = 20) {
    return this.request<{
      deliveries: Array<{
        id: number;
        webhook_id: number;
        event: string;
        payload: string;
        status: "success" | "failed" | "pending";
        response_status: number | null;
        response_body: string | null;
        attempts: number;
        delivered_at: string | null;
        created_at: string;
      }>;
      page: number;
      limit: number;
    }>(`/api/webhooks/${id}/deliveries?page=${page}&limit=${limit}`);
  }

  async testWebhook(id: number) {
    return this.request<{ message: string }>(`/api/webhooks/${id}/test`, {
      method: "POST",
    });
  }

  // API Keys
  async listApiKeys() {
    return this.request<{
      apiKeys: Array<{
        id: number;
        user_id: number;
        name: string;
        key_prefix: string;
        permissions: string[];
        created_at: string;
        last_used_at: string | null;
        expires_at: string | null;
      }>;
    }>("/api/api-keys");
  }

  async createApiKey(data: {
    name: string;
    permissions: string[];
    expires_at?: string | null;
  }) {
    return this.request<{
      apiKey: {
        id: number;
        user_id: number;
        name: string;
        key_prefix: string;
        permissions: string[];
        created_at: string;
        last_used_at: string | null;
        expires_at: string | null;
        key: string;
      };
    }>("/api/api-keys", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async deleteApiKey(id: number) {
    return this.request<{ message: string }>(`/api/api-keys/${id}`, {
      method: "DELETE",
    });
  }

  // Sync
  async getSyncConfig() {
    return this.request<{
      config: {
        provider: string;
        enabled: boolean;
        schedule: string;
        scheduleLabel: string;
        remotePrefix: string;
        lastSyncAt: string | null;
        credentials: Record<string, string>;
      } | null;
    }>("/api/sync/config");
  }

  async saveSyncConfig(data: {
    provider: string;
    credentials: Record<string, unknown>;
    enabled?: boolean;
    schedule?: string;
    remotePrefix?: string;
  }) {
    return this.request<{ message: string }>("/api/sync/config", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async deleteSyncConfig() {
    return this.request<{ message: string }>("/api/sync/config", {
      method: "DELETE",
    });
  }

  async triggerSync() {
    return this.request<{ message: string }>("/api/sync/trigger", {
      method: "POST",
    });
  }

  async testSyncConnection(data: {
    provider: string;
    credentials: Record<string, unknown>;
    schedule?: string;
    remotePrefix?: string;
  }) {
    return this.request<{ message: string }>("/api/sync/test", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async getSyncStatus() {
    return this.request<{
      configured: boolean;
      enabled: boolean;
      schedule: string | null;
      scheduleLabel: string | null;
      lastSyncAt: string | null;
      lastLog: {
        id: number;
        status: "running" | "success" | "error";
        files_uploaded: number;
        error_message: string | null;
        started_at: string;
        completed_at: string | null;
      } | null;
    }>("/api/sync/status");
  }

  async getSyncLog(limit: number = 20) {
    return this.request<{
      logs: Array<{
        id: number;
        provider: string;
        status: "running" | "success" | "error";
        files_uploaded: number;
        error_message: string | null;
        started_at: string;
        completed_at: string | null;
      }>;
    }>(`/api/sync/log?limit=${limit}`);
  }

  async initSyncOAuth(data: {
    provider: string;
    clientId: string;
    clientSecret: string;
    folderId?: string;
    tenantId?: string;
    schedule?: string;
    remotePrefix?: string;
    enabled?: boolean;
  }) {
    return this.request<{ authUrl: string }>(
      `/api/sync/oauth/connect/${data.provider}`,
      {
        method: "POST",
        body: JSON.stringify({
          clientId: data.clientId,
          clientSecret: data.clientSecret,
          ...(data.folderId !== undefined ? { folderId: data.folderId } : {}),
          ...(data.tenantId !== undefined ? { tenantId: data.tenantId } : {}),
          schedule: data.schedule ?? "manual",
          remotePrefix: data.remotePrefix ?? "",
          enabled: data.enabled ?? true,
        }),
      },
    );
  }
}

// Conditional API client - uses demo client in demo mode, otherwise real API client
function createApiClient() {
  if (isDemoMode) {
    console.log("importing demo client");
    // Dynamically import demo client
    return import("./demo/demo-client").then((mod) => mod.demoClient);
  }
  return Promise.resolve(new ApiClient());
}

// Export a proxy that lazy-loads the appropriate client
let clientPromise: Promise<
  ApiClient | typeof import("./demo/demo-client").demoClient
> | null = null;

function getClient() {
  if (!clientPromise) {
    console.log("demo not enabled ");

    clientPromise = createApiClient();
  }
  return clientPromise;
}

// Export a proxy object that forwards all calls to the appropriate client
export const api = new Proxy({} as ApiClient, {
  get(target, prop) {
    return async (...args: any[]) => {
      const client = await getClient();
      const method = (client as any)[prop];
      if (typeof method === "function") {
        return method.apply(client, args);
      }
      return method;
    };
  },
});

// Export standalone functions for convenience
export const exportDocuments = () => api.exportDocuments();
export const exportDocumentsPlain = () => api.exportDocumentsPlain();
export const importDocuments = (file: File) => api.importDocuments(file);
