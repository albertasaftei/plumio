import { createRoot, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { api, type Document } from "./api";
import { createDocumentStore } from "./documentStore";

vi.mock("./api", () => ({
  api: {
    listAllDocuments: vi.fn(),
    toggleFavorite: vi.fn(),
    renameItem: vi.fn(),
  },
}));

const initial: Document[] = [
  { path: "/Folder", name: "Folder", type: "folder", modified: "", size: 0 },
  { path: "/Folder/Note.md", name: "Note", type: "file", modified: "", size: 10, favorite: false },
];

describe("document mutations under staged writes", () => {
  it("shows a favorite optimistically and rolls it back on rejection", async () => {
    const root = createRoot(dispose => ({ store: createDocumentStore(), dispose }));
    try {
      vi.mocked(api.listAllDocuments).mockResolvedValue({ items: initial });
      await root.store.load();
      flush();
      const request = Promise.withResolvers<never>();
      vi.mocked(api.toggleFavorite).mockReturnValue(request.promise);
      const mutation = root.store.toggleFavorite("/Folder/Note.md", true);
      const failure = expect(mutation).rejects.toThrow("Rejected");
      flush();
      expect(root.store.documents()[1].favorite).toBe(true);
      request.reject(new Error("Rejected"));
      await failure;
      flush();
      expect(root.store.documents()[1].favorite).toBe(false);
    } finally {
      root.dispose();
    }
  });

  it("reconciles an optimistic folder rename with the server path", async () => {
    const root = createRoot(dispose => ({ store: createDocumentStore(), dispose }));
    try {
      vi.mocked(api.listAllDocuments).mockResolvedValue({ items: initial });
      await root.store.load();
      flush();
      const request = Promise.withResolvers<{ message: string; newPath: string }>();
      vi.mocked(api.renameItem).mockReturnValue(request.promise);
      const mutation = root.store.renameItem("/Folder", "New Folder");
      flush();
      expect(root.store.documents().map(doc => doc.path)).toEqual(["/New Folder", "/New Folder/Note.md"]);
      request.resolve({ message: "Renamed", newPath: "/New-Folder" });
      await mutation;
      flush();
      expect(root.store.documents().map(doc => doc.path)).toEqual(["/New-Folder", "/New-Folder/Note.md"]);
    } finally {
      root.dispose();
    }
  });
});
