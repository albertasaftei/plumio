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

export default function DeletedPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { loadAllDocuments } = useAppLayout();
  const [deletedDocs, setDeletedDocs] = createSignal<Document[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [deleteConfirm, setDeleteConfirm] = createSignal<string | null>(null);

  const loadDeleted = async () => {
    setLoading(true);
    try {
      const result = await api.listDeletedDocuments();
      setDeletedDocs(result.items);
    } catch (error) {
      console.error("Failed to load deleted documents:", error);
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

    loadDeleted();
  });

  const handleRestore = async (path: string) => {
    try {
      await api.restoreDeletedDocument(path);
      await Promise.all([loadDeleted(), loadAllDocuments()]);
    } catch (error) {
      console.error("Failed to restore document:", error);
    }
  };

  const handlePermanentDelete = async (path: string) => {
    try {
      await api.permanentlyDeleteFromTrash(path);
      await loadDeleted();
      setDeleteConfirm(null);
    } catch (error) {
      console.error("Failed to permanently delete document:", error);
    }
  };

  const getDaysUntilPermanentDelete = (deletedAt: string | undefined) => {
    if (!deletedAt) return 0;
    const deletedDate = new Date(deletedAt);
    const deleteDate = new Date(
      deletedDate.getTime() + 30 * 24 * 60 * 60 * 1000,
    );
    const now = new Date();
    const diffMs = deleteDate.getTime() - now.getTime();
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    return Math.max(0, diffDays);
  };

  return (
    <DocumentListPage
      title={t("deleted.title")}
      icon="i-carbon-trash-can"
      loading={loading()}
      onBack={() => navigate(routes.homepage)}
      emptyState={
        <div class="text-center py-12">
          <div class="i-carbon-trash-can w-16 h-16 text-muted-body mx-auto mb-4" />
          <p class="text-secondary-body text-lg">{t("deleted.noItems")}</p>
          <p class="text-muted-body text-sm mt-2">{t("deleted.noItemsDesc")}</p>
        </div>
      }
    >
      <Show
        when={deletedDocs().length > 0}
        fallback={
          <div class="text-center py-12">
            <div class="i-carbon-trash-can w-16 h-16 text-muted-body mx-auto mb-4" />
            <p class="text-secondary-body text-lg">{t("deleted.noItems")}</p>
            <p class="text-muted-body text-sm mt-2">
              {t("deleted.noItemsDesc")}
            </p>
          </div>
        }
      >
        <div class="space-y-2 w-full">
          <For each={deletedDocs()}>
            {(doc) => {
              const daysLeft = getDaysUntilPermanentDelete(doc.deleted_at);
              return (
                <div class="bg-elevated rounded-lg p-4 transition-colors border border-base cursor-pointer">
                  <div class="flex items-center justify-between gap-4">
                    <div class="flex-1 min-w-0">
                      <div class="flex items-center gap-3">
                        <div class="i-carbon-document w-5 h-5 text-muted-body flex-shrink-0" />
                        <div class="flex-1 min-w-0">
                          <h3 class="text-body font-medium truncate mb-1">
                            {getDisplayName(doc.path)}
                          </h3>
                          <div class="flex items-center gap-4 text-sm text-secondary-body">
                            <span class="text-xs text-muted-body">
                              {t("deleted.deletedAt", {
                                date: formatDayRelativeDate(doc.deleted_at),
                              })}
                            </span>
                            <span class="text-xs text-yellow-400 dark:text-yellow-400 light:text-yellow-600">
                              {daysLeft === 0
                                ? t("deleted.deletesToday")
                                : daysLeft === 1
                                  ? t("deleted.deletesTomorrow")
                                  : t("deleted.deletesInDays", {
                                      days: String(daysLeft),
                                    })}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div class="flex items-center gap-2 flex-shrink-0">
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
                        class="text-red-500 hover:text-red-400"
                      >
                        <div class="i-carbon-trash-can w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            }}
          </For>
        </div>
      </Show>

      <AlertDialog
        isOpen={deleteConfirm() !== null}
        onCancel={() => setDeleteConfirm(null)}
        onConfirm={() => {
          const path = deleteConfirm();
          if (path) handlePermanentDelete(path);
        }}
        title={t("deleted.permanentDeleteTitle")}
        message={t("deleted.permanentDeleteConfirm")}
        confirmText={t("deleted.delete")}
        variant="danger"
      />
    </DocumentListPage>
  );
}
