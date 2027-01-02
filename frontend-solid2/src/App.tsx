import { createRouter, useLocation, useNavigate } from "@solidjs/router";
import type { StartRequestEvent } from "@solidjs/vite-plugin";
import { getRequestEvent } from "@solidjs/web";
import { createEffect, createSignal, onSettled, Show, type ParentProps } from "solid-js";
import { AuthenticatedLayout } from "~/components/AuthenticatedLayout";
import { api } from "~/lib/api";
import { fetchConfig } from "~/lib/config";
import { initializeTheme, syncThemeFromServer } from "~/lib/theme";
import Login from "~/routes/index";
import Register from "~/routes/register";
import ForgotPassword from "~/routes/forgot-password";
import ResetPassword from "~/routes/reset-password";
import ConfirmEmailChange from "~/routes/confirm-email-change";
import Homepage from "~/routes/homepage";
import Archive from "~/routes/archive";
import Deleted from "~/routes/deleted";
import Search from "~/routes/search";
import Tags from "~/routes/tags";
import JoinOrg from "~/routes/join-org";
import Settings from "~/routes/settings";
import NotFound from "~/routes/[...404]";
import { DemoBanner } from "~/components/DemoBanner";
import OfflineToast from "~/components/OfflineToast";
import ReloadPrompt from "~/components/ReloadPrompt";
import { DocumentEditor } from "./DocumentEditor";
import { I18nProvider } from "./i18n";
import "virtual:uno.css";
import "~/styles/globals.css";
import "~/styles/animations.css";

function documentUrl(path: string) {
  return "/file/" + path.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
}

function RequireSession(props: ParentProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [authorized, setAuthorized] = createSignal(false);

  onSettled(() => {
    let active = true;
    if (import.meta.env.VITE_DEMO_MODE === "true") {
      setAuthorized(true);
    } else {
      void api.validateSession().then((session) => {
        if (!active) return;
        if (!session.valid) {
          const next = location.pathname + location.search + location.hash;
          navigate(`/?${new URLSearchParams({ next })}`, { replace: true });
          return;
        }
        syncThemeFromServer(session.theme);
        setAuthorized(true);
      });
    }
    return () => { active = false; };
  });

  return (
    <Show when={authorized()} fallback={<p role="status">Checking session…</p>}>
      {props.children}
    </Show>
  );
}

function ProtectedLayout(props: ParentProps) {
  return (
    <RequireSession>
      <AuthenticatedLayout sessionValidated>{props.children}</AuthenticatedLayout>
    </RequireSession>
  );
}

function ProtectedSettings() {
  return <RequireSession><Settings sessionValidated /></RequireSession>;
}

function NotFoundPage() {
  const event = getRequestEvent() as StartRequestEvent | undefined;
  if (event?.response) event.response.status = 404;
  return <NotFound />;
}

function DocumentPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const path = () => decodeURIComponent(location.pathname.slice("/file".length));
  const [document, setDocument] = createSignal<{ content: string; path: string }>();
  const [error, setError] = createSignal("");

  createEffect(path, (documentPath) => {
    const controller = new AbortController();
    setDocument(undefined);
    setError("");

    void api.getDocument(documentPath, { signal: controller.signal, rememberForOffline: true }).then(
      (result) => {
        if (!controller.signal.aborted) setDocument(result);
      },
      (error: Error) => {
        if (!controller.signal.aborted) setError(error.message);
      },
    );
    return () => controller.abort();
  });

  return (
    <article class="flex flex-col flex-1 min-h-0 text-body">
      <h2 class="sr-only">{path()}</h2>
      <Show keyed when={document()?.path === path() && document()} fallback={
        <Show when={error()} fallback={<p>Loading document…</p>}>
          <p role="alert">{error()}</p>
        </Show>
      }>
        {(file) => <DocumentEditor file={file} onNavigate={(path) => navigate(documentUrl(path))} />}
      </Show>
    </article>
  );
}

const Router = createRouter({
  routes: [
    { path: "/", component: Login },
    { path: "/register", component: Register },
    { path: "/forgot-password", component: ForgotPassword },
    { path: "/reset-password", component: ResetPassword },
    { path: "/confirm-email-change", component: ConfirmEmailChange },
    { path: "/settings", component: ProtectedSettings },
    {
      path: "/",
      component: ProtectedLayout,
      children: [
        { path: "/homepage", component: Homepage },
        { path: "/file/*file", component: DocumentPage },
        { path: "/archive", component: Archive },
        { path: "/deleted", component: Deleted },
        { path: "/search", component: Search },
        { path: "/tags", component: Tags },
        { path: "/join-org", component: JoinOrg },
      ],
    },
    { path: "/*path", component: NotFoundPage },
  ],
});

export default function App() {
  onSettled(() => {
    initializeTheme();
    void fetchConfig();
  });

  return (
    <I18nProvider>
      <Router>{(props) => props.children}</Router>
      <DemoBanner />
      <OfflineToast message="You are offline. Changes will need a connection to save." />
      {import.meta.env.MODE === "production" && <ReloadPrompt workerUrl="/sw.js" />}
    </I18nProvider>
  );
}
