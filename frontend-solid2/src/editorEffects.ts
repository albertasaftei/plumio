import { createEffect, onSettled, type Context } from "solid-js";
export { omit as omitEditorProps } from "solid-js";
export type { JSX } from "@solidjs/web";

export const editorEffect = createEffect;

export function clientMount(run: () => void | (() => void) | Promise<void>) {
  onSettled(() => {
    const cleanup = run();
    if (typeof cleanup === "function") return cleanup;
  });
}

export function contextProvider<T>(context: Context<T>) {
  return context;
}
