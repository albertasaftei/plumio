import { useBeforeLeave } from "@solidjs/router";
import { createSignal, onSettled, Show } from "solid-js";
import Button from "~/components/Button";
import type { DocumentMenuContentProps } from "~/components/DocumentMenuContent";
import Editor from "~/components/Editor";
import MarkdownEditor from "~/components/MarkdownEditor";
import DocumentTagBar from "~/components/DocumentTagBar";
import { api } from "~/lib/api";
import { useAppLayout } from "~/lib/appLayoutContext";
import type { Tag } from "~/types/Tag.types";

const leaveWarning = "You have unsaved changes that may be lost. Leave anyway?";

export function DocumentEditor(props: {
  file: { path: string; content: string };
  onNavigate: (path: string) => void;
}) {
  const file = props.file;
  const layout = useAppLayout();
  let draft = file.content;
  let saved = draft;
  let saving = false;
  let saveRequested = false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout>;
  const [content, setContent] = createSignal(draft);
  const [status, setStatus] = createSignal<"Saved" | "Unsaved" | "Saving…">("Saved");
  const [error, setError] = createSignal("");
  const [live, setLive] = createSignal(true);
  const [tags, setTags] = createSignal<Tag[]>([]);
  const [tagMappings, setTagMappings] = createSignal<Record<string, number[]>>({});
  const [tagRevision, setTagRevision] = createSignal(0);
  const [notice, setNotice] = createSignal("");
  const name = file.path.split("/").pop() || "Document";
  const metadata = () => layout.allDocuments().find((item) => item.path === file.path);

  async function refreshTagMappings() {
    const { mappings } = await api.getTagMappings();
    if (!disposed) setTagMappings(mappings);
  }

  async function runDocumentAction(action: () => Promise<unknown>, needsSaved = false) {
    setNotice("");
    if (needsSaved && (saving || draft !== saved)) {
      setNotice("Save your changes before changing this document.");
      return;
    }
    try {
      await action();
    } catch (error) {
      if (!disposed) setNotice((error as Error).message);
    }
  }

  const documentMenu: Omit<DocumentMenuContentProps, "onClose"> = {
    path: file.path,
    name,
    type: "file",
    get isFavorite() { return metadata()?.favorite; },
    get color() { return metadata()?.color; },
    tags,
    tagMappings,
    onRename: () => void runDocumentAction(async () => {
      const newName = window.prompt("Rename to:", name)?.trim();
      if (!newName || newName === name) return;
      await layout.renameItem(file.path, newName);
    }, true),
    onDelete: () => layout.deleteItem(file.path),
    onArchive: () => void layout.archiveItem(file.path),
    onDuplicate: () => void runDocumentAction(() => layout.duplicateItem(file.path), true),
    onToggleFavorite: (favorite) => void layout.toggleFavorite(file.path, favorite),
    onSetColor: (color) => void layout.setItemColor(file.path, color),
    onToggleTag: (id, add) => void runDocumentAction(async () => {
      await api.bulkTag([file.path], id, add ? "add" : "remove");
      setTagRevision((revision) => revision + 1);
      await refreshTagMappings();
    }),
    onDownloadMarkdown: () => api.downloadDocumentAsMarkdown(name, draft),
    onDownloadPdf: () => api.downloadDocumentAsPdf(name, draft),
  };

  async function save() {
    clearTimeout(timer);
    if (disposed) return;
    if (saving) {
      saveRequested = true;
      return;
    }
    if (draft === saved) return;

    saving = true;
    setStatus("Saving…");
    setError("");
    const snapshot = draft;
    try {
      await api.saveDocument(file.path, snapshot);
      saved = snapshot;
    } catch (error) {
      if (!disposed) setError((error as Error).message);
    } finally {
      saving = false;
      if (!disposed) {
        setStatus(draft === saved ? "Saved" : "Unsaved");
        if (saveRequested) {
          saveRequested = false;
          void save();
        }
      }
    }
  }

  function change(next: string) {
    if (draft === next) return;
    draft = next;
    setContent(next);
    setError("");
    clearTimeout(timer);
    if (!saving) setStatus(draft === saved ? "Saved" : "Unsaved");
    if (saving || draft !== saved) timer = setTimeout(save, 1000);
  }

  useBeforeLeave((event) => {
    if (event.defaultPrevented || (!saving && draft === saved)) return;
    if (!window.confirm(leaveWarning)) {
      event.preventDefault();
    } else {
      clearTimeout(timer);
      saveRequested = false;
    }
  });

  onSettled(() => {
    const unprotect = layout.protectDocument(file.path, () => saving || draft !== saved);
    void api.listTags().then((result) => {
      if (!disposed) setTags(result.tags);
    }).catch(console.error);
    void refreshTagMappings().catch(console.error);

    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!saving && draft === saved) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      disposed = true;
      unprotect();
      clearTimeout(timer);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  });

  return (
    <section class="flex flex-col flex-1 min-h-0" aria-label="Document editor" onKeyDown={(event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    }}>
      <div class="h-12 shrink-0 border-b border-subtle flex items-center justify-between p-2 sm:px-4 bg-base">
        <div class="flex items-center border border-subtle rounded-md overflow-hidden">
          <Button type="button" variant="ghost" size="sm" class="rounded-none"
            title="Plain text editor" aria-label="Plain" active={!live()}
            aria-pressed={live() ? "false" : "true"} onClick={() => setLive(false)}>
            <div class="i-carbon-code w-4 h-4" />
            <span class="hidden sm:inline">Plain</span>
          </Button>
          <Button type="button" variant="ghost" size="sm" class="rounded-none"
            title="Live preview editor" aria-label="Live" active={live()}
            aria-pressed={live() ? "true" : "false"} onClick={() => setLive(true)}>
            <div class="i-carbon-view w-4 h-4" />
            <span class="hidden sm:inline">Live</span>
          </Button>
        </div>
        <div class="flex items-center gap-2">
          <span role="status" class={`text-xs ${status() === "Saved" ? "text-green-500" : status() === "Unsaved" ? "text-yellow-500" : "text-muted-body"}`}>
            {status()}
          </span>
          <Button type="button" variant="ghost" size="sm" class="disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={status() !== "Unsaved"} onClick={save}>
            Save
          </Button>
        </div>
      </div>
      <DocumentTagBar
        documentPath={file.path}
        revision={tagRevision()}
        onChange={() => void refreshTagMappings().catch(console.error)}
      />
      <Show when={error()}><p role="alert">{error()}</p></Show>
      <Show when={notice()}><p aria-live="polite">{notice()}</p></Show>
      <Show when={live()} fallback={<Editor content={content()} onChange={change} />}>
        <MarkdownEditor
          content={content()}
          onChange={change}
          documentPath={file.path}
          onInternalNavigate={props.onNavigate}
          documentMenu={documentMenu}
        />
      </Show>
    </section>
  );
}
