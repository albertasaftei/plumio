import { clientMount } from "~/lib/editorEffects";
import { createSignal, For, Show } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { api, type Document } from "~/lib/api";
import Button from "~/components/Button";
import AlertDialog from "~/components/AlertDialog";
import DocumentListPage from "~/components/DocumentListPage";
import { routes } from "~/routes";
import { getDisplayName } from "~/utils/document.utils";
import { useAppLayout } from "~/lib/appLayoutContext";
import { formatDayRelativeDate } from "~/utils/date.utils";
import { useI18n } from "~/i18n";

export default function ArchivePage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { loadAllDocuments } = useAppLayout();
  const [archivedDocs, setArchivedDocs] = createSignal<Document[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [deleteConfirm, setDeleteConfirm] = createSignal<string | null>(null);

  const loadArchived = async () => {
    setLoading(true);
    try {
      const result = await api.listArchivedDocuments();
      setArchivedDocs(result.items);
    } catch (error) {
      console.error("Failed to load archived documents:", error);
    } finally {
      setLoading(false);
    }
  };

  clientMount(async () => {
    // Validate session first
    const session = await api.validateSession();
    if (!session.valid) {
      navigate(routes.login);
      return;
    }

    loadArchived();
  });

  const handleRestore = async (path: string) => {
    try {
      await api.unarchiveDocument(path);
      await Promise.all([loadArchived(), loadAllDocuments()]);
    } catch (error) {
      console.error("Failed to restore document:", error);
    }
  };

  const handleDelete = async (path: string) => {
    try {
      await api.permanentlyDeleteDocument(path);
      await loadArchived();
      setDeleteConfirm(null);
    } catch (error) {
      console.error("Failed to delete document:", error);
    }
  };

  return (
    <DocumentListPage
      title={t("archive.title")}
      icon="i-carbon-archive"
      loading={loading()}
      onBack={() => navigate(routes.homepage)}
      emptyState={
        <div class="text-center py-12 text-secondary-body">
          <div class="i-carbon-folder-off w-16 h-16 mx-auto mb-4 opacity-50" />
          <p>{t("archive.noItems")}</p>
        </div>
      }
    >
      <Show
        when={archivedDocs().length > 0}
        fallback={
          <div class="text-center py-12 text-secondary-body">
            <div class="i-carbon-folder-off w-16 h-16 mx-auto mb-4 opacity-50" />
            <p>{t("archive.noItems")}</p>
          </div>
        }
      >
        <div class="space-y-2 w-full">
          <For each={archivedDocs()}>
            {(doc) => (
              <div class="bg-elevated rounded-lg p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 transition-colors border border-base">
                <div class="flex items-center gap-3 flex-1 min-w-0">
                  <div class="i-carbon-document w-5 h-5 text-muted-body flex-shrink-0" />
                  <div class="min-w-0 flex-1">
                    <p class="text-body font-medium truncate mb-1">
                      {getDisplayName(doc.path)}
                    </p>
                    <Show when={doc.archived_at}>
                      <p class="text-xs text-muted-body">
                        {t("archive.archivedAt", { date: formatDayRelativeDate(doc.archived_at) })}
                      </p>
                    </Show>
                  </div>
                </div>

                <div class="flex items-center gap-2 w-full sm:w-auto">
                  <Button
                    onClick={() => handleRestore(doc.path)}
                    variant="secondary"
                    size="sm"
                  >
                    <div class="i-carbon-reset w-4 h-4" />
                  </Button>

                  <Button
                    onClick={() => setDeleteConfirm(doc.path)}
                    variant="secondary"
                    size="sm"
                    title="Delete permanently"
                    class="text-red-500 hover:text-red-400"
                  >
                    <div class="i-carbon-trash-can w-4 h-4" />
                  </Button>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>

      <AlertDialog
        isOpen={!!deleteConfirm()}
        title={t("archive.deleteTitle")}
        onConfirm={() => deleteConfirm() && handleDelete(deleteConfirm()!)}
        onCancel={() => setDeleteConfirm(null)}
      >
        <p class="text-secondary-body">
          {t("archive.deleteConfirm", { name: deleteConfirm() ? getDisplayName(deleteConfirm()!) : "" })}
        </p>
      </AlertDialog>
    </DocumentListPage>
  );
}
