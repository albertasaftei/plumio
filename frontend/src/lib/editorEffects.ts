import { createEffect, on, onCleanup, onMount, splitProps, type Context } from "solid-js";
export type { JSX } from "solid-js";

export function editorEffect<T>(
  read: () => T,
  apply: (value: T) => void | (() => void),
) {
  createEffect(on(read, (value) => {
    const cleanup = apply(value);
    if (cleanup) onCleanup(cleanup);
  }));
}

export function omitEditorProps<T extends object, K extends readonly (keyof T)[]>(
  props: T,
  ...keys: K
) {
  return splitProps(props, keys)[1];
}

export function clientMount(run: () => void | (() => void) | Promise<void>) {
  onMount(() => {
    const cleanup = run();
    if (typeof cleanup === "function") onCleanup(cleanup);
  });
}

export function contextProvider<T>(context: Context<T>) {
  return context.Provider;
}
