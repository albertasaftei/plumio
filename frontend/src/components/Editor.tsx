import type { EditorProps } from "~/types/Editor.types";

export default function Editor(props: EditorProps) {
  return (
    <div class="flex-1 min-h-0 flex flex-col w-full max-w-5xl mx-auto bg-base">
      <textarea
        aria-label="Markdown source"
        value={props.content}
        onInput={(event) => props.onChange(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key !== "Tab" || event.shiftKey) return;
          event.preventDefault();
          const input = event.currentTarget;
          input.setRangeText("  ", input.selectionStart, input.selectionEnd, "end");
          props.onChange(input.value);
        }}
        class="flex-1 min-h-0 w-full p-3 sm:p-6 bg-base font-mono text-sm text-body sm:text-base resize-none focus:outline-none"
        placeholder="Start writing your markdown..."
        spellcheck={false}
      />
    </div>
  );
}
