import "virtual:uno.css";
import "./styles/globals.css";
import { Errored, Loading, onSettled } from "solid-js";
import { AuthenticatedLayout } from "./components/AuthenticatedLayout";
import { I18nProvider } from "./i18n";
import { initializeTheme } from "./lib/theme";
import { Router } from "./router";

export default function App() {
  onSettled(initializeTheme);

  return (
    <Errored fallback={(error) => <main role="alert">{String(error())}</main>}>
      <I18nProvider>
        <Router>
          {(props) => (
            <AuthenticatedLayout>
              <Loading fallback={<main>Loading...</main>}>{props.children}</Loading>
            </AuthenticatedLayout>
          )}
        </Router>
      </I18nProvider>
    </Errored>
  );
}
