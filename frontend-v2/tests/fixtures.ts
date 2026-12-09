import { test as base, expect } from "@playwright/test";
import type { Document } from "../src/lib/api";

export const organization = { id: 1, name: "Migration fixtures", slug: "migration", role: "admin" };
export const token = "e30.eyJ1c2VySWQiOjEsInVzZXJuYW1lIjoibWlncmF0aW9uIiwiaXNBZG1pbiI6ZmFsc2V9.fixture";
const modified = "2026-01-01T00:00:00.000Z";
export const documentPaths = ["/Migration.md", "/Folder/100% ready 猫.md", "/Folder/literal%20name.md"];

interface Save {
  path: string;
  content: string;
}

interface Backend {
  documents: Document[];
  contents: Map<string, string>;
  saves: Save[];
  requestedPaths: string[];
  failFavorite: boolean;
  failSave: boolean;
  saveDelay: number;
  favoriteRequests: number;
  favoriteDelay: number;
  unhandled: string[];
}

export const test = base.extend<{ backend: Backend }>({
  backend: [async ({ page }, use) => {
    const backend: Backend = {
      documents: [
        { name: "Folder", path: "/Folder", type: "folder", modified, size: 0 },
        ...documentPaths.map(path => ({
          name: path.split("/").pop()!.replace(/\.md$/, ""),
          path, type: "file" as const, modified, size: 20, favorite: false,
        })),
      ],
      contents: new Map(documentPaths.map(path => [path, `# ${path.split("/").pop()}\n\nOriginal content\n`])),
      saves: [], requestedPaths: [], failFavorite: false, failSave: false,
      saveDelay: 0, favoriteRequests: 0, favoriteDelay: 0, unhandled: [],
    };
    const errors: string[] = [];
    const diagnostics: string[] = [];
    await page.addInitScript(() => {
      const warn = console.warn.bind(console);
      console.warn = (...data: unknown[]) => {
        if (data.some(value => typeof value === "string" && /\[[A-Z_]{5,}\]/.test(value))) {
          warn(...data, new Error("Diagnostic callsite").stack);
        } else warn(...data);
      };
    });
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (/\[[A-Z_]{5,}\]|outside (?:a )?tracking|write.*owned scope/i.test(message.text())) {
        diagnostics.push(message.text());
      }
    });
    await page.route("**/api/**", async route => {
      const request = route.request();
      const url = new URL(request.url());
      const json = (body: unknown, status = 200) => route.fulfill({ json: body, status });
      switch (url.pathname) {
        case "/api/auth/check-setup": return json({ needsSetup: false });
        case "/api/auth/login": return json({ token, username: "migration", theme: "dark", currentOrganization: organization });
        case "/api/auth/validate": return json({ valid: true, userId: 1, username: "migration", theme: "dark" });
        case "/api/documents/list": return json({ items: backend.documents });
        case "/api/documents/content": {
          const path = url.searchParams.get("path")!;
          backend.requestedPaths.push(path);
          if (!backend.contents.has(path)) return json({ error: `Unknown fixture document: ${path}` }, 404);
          return json({ path, content: backend.contents.get(path) });
        }
        case "/api/documents/save": {
          const save = request.postDataJSON() as Save;
          backend.saves.push(save);
          if (backend.saveDelay) await new Promise(resolve => setTimeout(resolve, backend.saveDelay));
          if (backend.failSave) return json({ error: "Fixture save rejected" }, 500);
          backend.contents.set(save.path, save.content);
          return json({ message: "Saved", path: save.path });
        }
        case "/api/documents/favorite": {
          backend.favoriteRequests++;
          if (backend.favoriteDelay) await new Promise(resolve => setTimeout(resolve, backend.favoriteDelay));
          if (backend.failFavorite) return json({ error: "Fixture favorite rejected" }, 500);
          const data = request.postDataJSON() as { path: string; favorite: boolean };
          backend.documents = backend.documents.map(doc => doc.path === data.path ? { ...doc, favorite: data.favorite } : doc);
          return json({ message: "Updated" });
        }
        case "/api/tags": return json({ tags: [] });
        case "/api/tags/mappings": return json({ mappings: {} });
        case "/api/tags/document": return json({ tags: [] });
        case "/api/attachments/list": return json({ attachments: [] });
        case "/api/organizations": return json({ organizations: [{ ...organization, createdAt: modified }] });
        case "/api/organizations/1/role": return json({ role: "admin" });
        case "/api/notifications/unread-count": return json({ count: 0 });
        case "/api/version/check": return json({ latestVersion: null, releaseUrl: null });
        case "/api/config": return json({ registration_enabled: true });
        default:
          backend.unhandled.push(`${request.method()} ${url.pathname}`);
          return json({ error: "No fixture for this API request" }, 501);
      }
    });
    await use(backend);
    expect(backend.unhandled, "Unexpected API requests").toEqual([]);
    expect(errors, "Uncaught browser errors").toEqual([]);
    expect(diagnostics, "Solid migration diagnostics").toEqual([]);
  }, { auto: true }],
});

export { expect };
