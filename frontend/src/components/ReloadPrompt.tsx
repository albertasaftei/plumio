import { createSignal, Show } from "solid-js";
import { clientMount } from "~/lib/editorEffects";

export default function ReloadPrompt(props: { workerUrl?: string }) {
  const [needRefresh, setNeedRefresh] = createSignal(false);
  const [offlineReady, setOfflineReady] = createSignal(false);
  let registration: ServiceWorkerRegistration | undefined;
  let reloading = false;

  clientMount(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    let active = true;
    let interval: ReturnType<typeof setInterval>;
    let stopWatching = () => {};
    let cleanupRegistration = () => {};
    const hadController = Boolean(navigator.serviceWorker.controller);

    const register = props.workerUrl
      ? navigator.serviceWorker.register(props.workerUrl)
      : navigator.serviceWorker.ready;
    void register.then((reg) => {
      if (!active) return;
      registration = reg;
      if (reg.waiting) setNeedRefresh(true);
      if (reg.active && !hadController) setOfflineReady(true);
      interval = setInterval(() => void reg.update().catch(console.warn), 60 * 60 * 1000);

      const onUpdate = () => {
        stopWatching();
        const worker = reg.installing;
        if (!worker) return;
        const onStateChange = () => {
          if (worker.state !== "installed") return;
          if (navigator.serviceWorker.controller) setNeedRefresh(true);
          else setOfflineReady(true);
        };
        worker.addEventListener("statechange", onStateChange);
        stopWatching = () => worker.removeEventListener("statechange", onStateChange);
      };
      reg.addEventListener("updatefound", onUpdate);
      onUpdate();
      cleanupRegistration = () => {
        reg.removeEventListener("updatefound", onUpdate);
        stopWatching();
      };
    }).catch(console.warn);

    const onControllerChange = () => {
      if (reloading) window.location.reload();
    };
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange
    );

    return () => {
      active = false;
      clearInterval(interval);
      cleanupRegistration();
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange
      );
    };
  });

  const updateServiceWorker = () => {
    const waiting = registration?.waiting;
    if (waiting) {
      reloading = true;
      waiting.postMessage({ type: "SKIP_WAITING" });
    }
  };

  const close = () => {
    setOfflineReady(false);
    setNeedRefresh(false);
  };

  return (
    <Show when={offlineReady() || needRefresh()}>
      <div class="fixed bottom-6 right-6 z-[100] max-w-sm rounded-lg border shadow-xl overflow-hidden transform transition-all duration-300 ease-out animate-toast-slide-in bg-blue-500/90 border-blue-400 text-white">
        <div class="flex flex-col gap-2 px-4 py-3">
          <div class="flex items-center gap-3">
            <div class="i-carbon-information-filled w-5 h-5 flex-shrink-0" />
            <span class="text-sm font-medium">
              <Show
                when={needRefresh()}
                fallback={props.workerUrl ? "Offline page ready" : "App ready to work offline"}
              >
                New content available. Reload to update.
              </Show>
            </span>
          </div>
          <div class="flex items-center justify-end gap-2">
            <Show when={needRefresh()}>
              <button
                class="px-3 py-1 text-xs font-medium rounded bg-white/20 hover:bg-white/30 transition-colors"
                onClick={updateServiceWorker}
              >
                Reload
              </button>
            </Show>
            <button
              class="px-3 py-1 text-xs font-medium rounded bg-white/10 hover:bg-white/20 transition-colors"
              onClick={close}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </Show>
  );
}
