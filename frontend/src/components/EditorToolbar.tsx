import { Component, createSignal, Show } from "solid-js";
import { Popover } from "@kobalte/core/popover";
import DocumentMenuContent, {
  type DocumentMenuContentProps,
} from "./DocumentMenuContent";

interface ActiveState {
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  inlineCode?: boolean;
  highlight?: boolean;
  link?: boolean;
  textColor?: string | null;
  fontFamily?: string | null;
  fontSize?: string | null;
  headingLevel?: number | null;
  bulletList?: boolean;
  orderedList?: boolean;
  taskList?: boolean;
  blockquote?: boolean;
  codeBlock?: boolean;
  inTable?: boolean;
}

const TEXT_COLORS = [
  { name: "Red", value: "#ef4444" },
  { name: "Orange", value: "#f97316" },
  { name: "Amber", value: "#f59e0b" },
  { name: "Yellow", value: "#eab308" },
  { name: "Green", value: "#22c55e" },
  { name: "Teal", value: "#14b8a6" },
  { name: "Blue", value: "#3b82f6" },
  { name: "Indigo", value: "#6366f1" },
  { name: "Purple", value: "#a855f7" },
  { name: "Pink", value: "#ec4899" },
  { name: "White", value: "#f9fafb" },
  { name: "Light Gray", value: "#9ca3af" },
];

const FONT_FAMILIES = [
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times New Roman", value: "'Times New Roman', serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
  { label: "Trebuchet MS", value: "'Trebuchet MS', sans-serif" },
  { label: "Courier New", value: "'Courier New', Courier, monospace" },
];

const FONT_SIZES = [
  { label: "10", value: "10px" },
  { label: "12", value: "12px" },
  { label: "14", value: "14px" },
  { label: "16", value: "16px" },
  { label: "18", value: "18px" },
  { label: "20", value: "20px" },
  { label: "24", value: "24px" },
  { label: "28", value: "28px" },
  { label: "32", value: "32px" },
  { label: "36", value: "36px" },
  { label: "48", value: "48px" },
];

interface ToolbarProps {
  onCommand: (command: string, payload?: any) => void;
  hasSelection?: boolean;
  activeState?: ActiveState;
  showAttachments?: boolean;
  attachmentCount?: number;
  documentMenu?: Omit<DocumentMenuContentProps, "onClose">;
}

interface ToolbarButtonProps {
  icon?: string;
  label?: string;
  title: string;
  onClick: () => void;
  class?: string;
  iconClass?: string;
  disabled?: boolean;
  active?: boolean;
}

const isMac =
  typeof navigator !== "undefined" && /Mac/.test(navigator.platform);
const mod = isMac ? "⌘" : "Ctrl+";

const ToolbarButton: Component<ToolbarButtonProps> = (props) => {
  const handleMouseDown = (e: MouseEvent) => {
    if (props.disabled) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    props.onClick();
  };

  return (
    <button
      type="button"
      disabled={props.disabled}
      class={`toolbar-button p-1.5 rounded transition-colors duration-150 cursor-pointer ${
        props.disabled
          ? "text-muted-body cursor-not-allowed"
          : props.active
            ? "bg-elevated text-[var(--color-primary)]"
            : "text-secondary-body hover:text-body hover:bg-elevated active:bg-elevated"
      } ${props.class || ""}`}
      title={props.title}
      aria-label={props.title}
      aria-pressed={props.active === undefined ? undefined : props.active ? "true" : "false"}
      onMouseDown={handleMouseDown}
      onClick={(event) => {
        if (event.detail === 0) props.onClick();
      }}
    >
      {props.label ? (
        <span class="text-xs font-bold leading-none">{props.label}</span>
      ) : (
        <div class={`${props.icon} ${props.iconClass || "w-4 h-4"}`} />
      )}
    </button>
  );
};

const ToolbarDivider: Component = () => (
  <div class="w-px h-5 bg-[var(--color-border)] mx-0.5 shrink-0" />
);

export default function EditorToolbar(props: ToolbarProps) {
  const s = () => props.activeState || {};
  const [showColorPicker, setShowColorPicker] = createSignal(false);
  const [showFontPicker, setShowFontPicker] = createSignal(false);
  const [showFontSizePicker, setShowFontSizePicker] = createSignal(false);
  const [showTablePicker, setShowTablePicker] = createSignal(false);
  const [showDocMenu, setShowDocMenu] = createSignal(false);
  const [hoveredTable, setHoveredTable] = createSignal({ rows: 0, cols: 0 });

  // Derive a short display label for the active font
  const activeFontLabel = () => {
    const ff = s().fontFamily;
    if (!ff) return null;
    return FONT_FAMILIES.find((f) => f.value === ff)?.label ?? "Custom";
  };

  // Derive a short display label for the active font size
  const activeFontSizeLabel = () => {
    const fs = s().fontSize;
    if (!fs) return null;
    return FONT_SIZES.find((f) => f.value === fs)?.label ?? fs;
  };

  return (
    <div class="editor-toolbar flex items-center gap-0.5 px-3 py-1.5 bg-base border-b border-base overflow-x-auto shrink-0">
      {/* Undo / Redo */}
      <ToolbarButton
        icon="i-carbon-undo"
        title={`Undo (${mod}Z)`}
        onClick={() => props.onCommand("undo")}
      />
      <ToolbarButton
        icon="i-carbon-redo"
        title={`Redo (${mod}${isMac ? "⇧Z" : "Shift+Z"})`}
        onClick={() => props.onCommand("redo")}
      />

      <ToolbarDivider />

      {/* Font Family */}
      <Popover
        open={showFontPicker()}
        onOpenChange={(isOpen) => {
          if (!props.hasSelection && !s().fontFamily) return;
          setShowFontPicker(isOpen);
        }}
      >
        <Popover.Trigger
          as={(triggerProps: any) => (
            <button
              {...triggerProps}
              type="button"
              disabled={!props.hasSelection && !s().fontFamily}
              onMouseDown={(e: MouseEvent) => {
                e.preventDefault();
                triggerProps.onClick?.(e);
              }}
              title="Font Family"
              class={`toolbar-button px-1.5 py-1 rounded transition-colors duration-150 cursor-pointer flex items-center gap-1 max-w-[80px] ${
                !props.hasSelection && !s().fontFamily
                  ? "text-muted-body cursor-not-allowed opacity-50"
                  : s().fontFamily
                    ? "bg-elevated text-[var(--color-primary)]"
                    : "text-secondary-body hover:text-body hover:bg-elevated"
              }`}
            >
              <span
                class="text-[11px] font-medium leading-none truncate"
                style={{ "font-family": s().fontFamily || "inherit" }}
              >
                {activeFontLabel() ?? "Font"}
              </span>
              <div class="i-carbon-chevron-down w-2.5 h-2.5 shrink-0 opacity-60" />
            </button>
          )}
        />
        <Popover.Portal>
          <Popover.Content class="mt-1 bg-surface border border-base rounded-lg shadow-lg p-1.5 z-50 animate-slide-down min-w-[160px]">
            <p class="text-[10px] text-muted-body uppercase tracking-wide mb-1 px-1.5">
              Font Family
            </p>
            {FONT_FAMILIES.map((f) => (
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  props.onCommand("setFontFamily", f.value);
                  setShowFontPicker(false);
                }}
                class={`w-full text-left px-2 py-1.5 rounded text-sm transition-colors cursor-pointer hover:bg-elevated ${
                  s().fontFamily === f.value
                    ? "text-[var(--color-primary)] bg-elevated"
                    : "text-body"
                }`}
                style={{ "font-family": f.value }}
              >
                {f.label}
              </button>
            ))}
            <Show when={!!s().fontFamily}>
              <div class="border-t border-base mt-1 pt-1">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    props.onCommand("setFontFamily", null);
                    setShowFontPicker(false);
                  }}
                  class="w-full text-[11px] text-secondary-body hover:text-body hover:bg-elevated rounded px-2 py-1 text-left transition-colors cursor-pointer"
                >
                  Reset to default
                </button>
              </div>
            </Show>
          </Popover.Content>
        </Popover.Portal>
      </Popover>

      {/* Font Size */}
      <Popover
        open={showFontSizePicker()}
        onOpenChange={(isOpen) => {
          if (!props.hasSelection && !s().fontSize) return;
          setShowFontSizePicker(isOpen);
        }}
      >
        <Popover.Trigger
          as={(triggerProps: any) => (
            <button
              {...triggerProps}
              type="button"
              disabled={!props.hasSelection && !s().fontSize}
              onMouseDown={(e: MouseEvent) => {
                e.preventDefault();
                triggerProps.onClick?.(e);
              }}
              title="Font Size"
              class={`toolbar-button px-1.5 py-1 rounded transition-colors duration-150 cursor-pointer flex items-center gap-1 max-w-[64px] ${
                !props.hasSelection && !s().fontSize
                  ? "text-muted-body cursor-not-allowed opacity-50"
                  : s().fontSize
                    ? "bg-elevated text-[var(--color-primary)]"
                    : "text-secondary-body hover:text-body hover:bg-elevated"
              }`}
            >
              <span class="text-[11px] font-medium leading-none truncate">
                {activeFontSizeLabel() ?? "Size"}
              </span>
              <div class="i-carbon-chevron-down w-2.5 h-2.5 shrink-0 opacity-60" />
            </button>
          )}
        />
        <Popover.Portal>
          <Popover.Content class="mt-1 bg-surface border border-base rounded-lg shadow-lg p-1.5 z-50 animate-slide-down min-w-[100px]">
            <p class="text-[10px] text-muted-body uppercase tracking-wide mb-1 px-1.5">
              Font Size
            </p>
            {FONT_SIZES.map((f) => (
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  props.onCommand("setFontSize", f.value);
                  setShowFontSizePicker(false);
                }}
                class={`w-full text-left px-2 py-1.5 rounded text-sm transition-colors cursor-pointer hover:bg-elevated ${
                  s().fontSize === f.value
                    ? "text-[var(--color-primary)] bg-elevated"
                    : "text-body"
                }`}
                style={{ "font-size": f.value }}
              >
                {f.label}
              </button>
            ))}
            <Show when={!!s().fontSize}>
              <div class="border-t border-base mt-1 pt-1">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    props.onCommand("setFontSize", null);
                    setShowFontSizePicker(false);
                  }}
                  class="w-full text-[11px] text-secondary-body hover:text-body hover:bg-elevated rounded px-2 py-1 text-left transition-colors cursor-pointer"
                >
                  Reset to default
                </button>
              </div>
            </Show>
          </Popover.Content>
        </Popover.Portal>
      </Popover>

      <ToolbarDivider />

      {/* Text formatting */}
      <ToolbarButton
        icon="i-carbon-text-bold"
        title={`Bold (${mod}B)`}
        active={s().bold}
        onClick={() => props.onCommand("toggleBold")}
      />
      <ToolbarButton
        icon="i-carbon-text-italic"
        title={`Italic (${mod}I)`}
        active={s().italic}
        onClick={() => props.onCommand("toggleItalic")}
      />
      <ToolbarButton
        icon="i-carbon-text-strikethrough"
        title="Strikethrough"
        active={s().strikethrough}
        onClick={() => props.onCommand("toggleStrikethrough")}
      />
      <ToolbarButton
        icon="i-carbon-code"
        title="Inline Code"
        active={s().inlineCode}
        onClick={() => props.onCommand("toggleInlineCode")}
      />
      <ToolbarButton
        icon="i-carbon-text-highlight"
        title="Highlight"
        active={s().highlight}
        onClick={() => props.onCommand("toggleHighlight")}
      />

      {/* Text Color */}
      <Popover
        open={showColorPicker()}
        onOpenChange={(isOpen) => {
          if (!props.hasSelection && !s().textColor) return;
          setShowColorPicker(isOpen);
        }}
      >
        <Popover.Trigger
          as={(triggerProps: any) => (
            <button
              {...triggerProps}
              type="button"
              disabled={!props.hasSelection && !s().textColor}
              onMouseDown={(e: MouseEvent) => {
                e.preventDefault();
                triggerProps.onClick?.(e);
              }}
              title="Text Color"
              class={`toolbar-button p-1.5 rounded transition-colors duration-150 cursor-pointer flex flex-col items-center gap-0.5 ${
                !props.hasSelection && !s().textColor
                  ? "text-muted-body cursor-not-allowed opacity-50"
                  : s().textColor
                    ? "bg-elevated text-[var(--color-primary)]"
                    : "text-secondary-body hover:text-body hover:bg-elevated"
              }`}
            >
              <span
                class="text-xs font-bold leading-none"
                style={{ color: s().textColor || "currentColor" }}
              >
                A
              </span>
              <span
                class="w-3 h-0.5 rounded-full transition-colors"
                style={{
                  "background-color": s().textColor || "currentColor",
                  opacity: s().textColor ? "1" : "0.4",
                }}
              />
            </button>
          )}
        />
        <Popover.Portal>
          <Popover.Content class="mt-1 bg-surface border border-base rounded-lg shadow-lg p-2 z-50 animate-slide-down">
            <p class="text-[10px] text-muted-body uppercase tracking-wide mb-1.5 px-0.5">
              Text Color
            </p>
            <div class="grid grid-cols-6 gap-1 mb-1.5">
              {TEXT_COLORS.map((c) => (
                <button
                  type="button"
                  title={c.name}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    props.onCommand("setTextColor", c.value);
                    setShowColorPicker(false);
                  }}
                  class={`w-5 h-5 rounded-sm border-2 transition-transform hover:scale-110 cursor-pointer ${
                    s().textColor === c.value
                      ? "border-white"
                      : "border-transparent"
                  }`}
                  style={{ "background-color": c.value }}
                />
              ))}
            </div>
            <Show when={!!s().textColor}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  props.onCommand("setTextColor", null);
                  setShowColorPicker(false);
                }}
                class="w-full text-[11px] text-secondary-body hover:text-body hover:bg-elevated rounded px-2 py-1 text-left transition-colors cursor-pointer"
              >
                Remove color
              </button>
            </Show>
          </Popover.Content>
        </Popover.Portal>
      </Popover>

      <ToolbarDivider />

      {/* Headings */}
      <ToolbarButton
        label="H1"
        title={`Heading 1 (${mod}1)`}
        active={s().headingLevel === 1}
        onClick={() => props.onCommand("setHeading", 1)}
        class="min-w-[28px] justify-center"
      />
      <ToolbarButton
        label="H2"
        title={`Heading 2 (${mod}2)`}
        active={s().headingLevel === 2}
        onClick={() => props.onCommand("setHeading", 2)}
        class="min-w-[28px] justify-center"
      />
      <ToolbarButton
        label="H3"
        title={`Heading 3 (${mod}3)`}
        active={s().headingLevel === 3}
        onClick={() => props.onCommand("setHeading", 3)}
        class="min-w-[28px] justify-center"
      />

      <ToolbarDivider />

      {/* Lists */}
      <ToolbarButton
        icon="i-carbon-list-bulleted"
        title="Bullet List"
        active={s().bulletList && !s().taskList}
        onClick={() => props.onCommand("toggleBulletList")}
      />
      <ToolbarButton
        icon="i-carbon-list-numbered"
        title="Ordered List"
        active={s().orderedList}
        onClick={() => props.onCommand("toggleOrderedList")}
      />
      <ToolbarButton
        icon="i-carbon-checkbox-checked"
        title="Task List"
        active={s().taskList}
        onClick={() => props.onCommand("toggleTaskList")}
      />

      <ToolbarDivider />

      {/* Blocks & Insert */}
      <ToolbarButton
        icon="i-carbon-quotes"
        title="Blockquote"
        active={s().blockquote}
        onClick={() => props.onCommand("toggleBlockquote")}
      />
      <ToolbarButton
        icon="i-carbon-terminal"
        title={`Code Block (${mod}${isMac ? "⌥" : "Alt+"}C)`}
        active={s().codeBlock}
        onClick={() => props.onCommand("toggleCodeBlock")}
      />
      <ToolbarButton
        icon="i-carbon-pen"
        title="Sketch"
        onClick={() => props.onCommand("insertSketch")}
      />
      <ToolbarButton
        icon="i-carbon-link"
        title={s().link ? "Edit Link" : "Add Link"}
        active={s().link}
        disabled={!props.hasSelection && !s().link}
        onClick={() => props.onCommand("toggleLink")}
      />
      <ToolbarButton
        icon="i-carbon-subtract"
        title="Horizontal Rule"
        onClick={() => props.onCommand("insertHorizontalRule")}
      />

      {/* Insert Table */}
      <Popover open={showTablePicker()} onOpenChange={setShowTablePicker}>
        <Popover.Trigger
          as={(triggerProps: any) => (
            <button
              {...triggerProps}
              type="button"
              onMouseDown={(e: MouseEvent) => {
                e.preventDefault();
                triggerProps.onClick?.(e);
              }}
              title="Insert Table"
              class="toolbar-button p-1.5 rounded transition-colors duration-150 cursor-pointer text-secondary-body hover:text-body hover:bg-elevated active:bg-elevated"
            >
              <div class="i-carbon-table-split w-4 h-4" />
            </button>
          )}
        />
        <Popover.Portal>
          <Popover.Content class="mt-1 bg-surface border border-base rounded-lg shadow-lg p-2 z-50 animate-slide-down">
            <p class="text-[10px] text-muted-body uppercase tracking-wide mb-2 px-0.5">
              Insert Table
            </p>
            <div
              class="flex flex-col gap-0.5"
              onMouseLeave={() => setHoveredTable({ rows: 0, cols: 0 })}
            >
              {Array.from({ length: 8 }, (_, rowIdx) => (
                <div class="flex gap-0.5">
                  {Array.from({ length: 8 }, (_, colIdx) => (
                    <button
                      type="button"
                      aria-label={`Insert ${rowIdx + 1} × ${colIdx + 1} table`}
                      class={`w-5 h-5 rounded-sm border transition-colors cursor-pointer ${
                        rowIdx < hoveredTable().rows &&
                        colIdx < hoveredTable().cols
                          ? "bg-[var(--color-primary)] border-[var(--color-primary)] opacity-80"
                          : "bg-elevated border-base hover:border-[var(--color-primary)]"
                      }`}
                      onMouseEnter={() =>
                        setHoveredTable({ rows: rowIdx + 1, cols: colIdx + 1 })
                      }
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        props.onCommand("insertTable", { rows: rowIdx + 1, cols: colIdx + 1 });
                        setShowTablePicker(false);
                        setHoveredTable({ rows: 0, cols: 0 });
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
            <p class="text-[11px] text-muted-body text-center mt-2">
              {hoveredTable().rows > 0
                ? `${hoveredTable().rows} × ${hoveredTable().cols}`
                : "Hover to select size"}
            </p>
          </Popover.Content>
        </Popover.Portal>
      </Popover>

      <Show when={s().inTable}>
        <ToolbarDivider />

        <ToolbarButton
          icon="i-carbon-sort-ascending"
          title="Sort Column Ascending"
          onClick={() => props.onCommand("sortTableAscending")}
        />
        <ToolbarButton
          icon="i-carbon-sort-descending"
          title="Sort Column Descending"
          onClick={() => props.onCommand("sortTableDescending")}
        />
        <ToolbarButton
          label="+↓"
          title="Add Row Below"
          onClick={() => props.onCommand("addRowAfter")}
        />
        <ToolbarButton
          label="−R"
          title="Delete Current Row"
          onClick={() => props.onCommand("deleteRow")}
        />
        <ToolbarButton
          label="+←"
          title="Add Column Left"
          onClick={() => props.onCommand("addColBefore")}
        />
        <ToolbarButton
          label="−←"
          title="Delete Column to Left"
          onClick={() => props.onCommand("deleteColBefore")}
        />
        <ToolbarButton
          label="+→"
          title="Add Column Right"
          onClick={() => props.onCommand("addColAfter")}
        />
        <ToolbarButton
          label="−→"
          title="Delete Column to Right"
          onClick={() => props.onCommand("deleteColAfter")}
        />
        <ToolbarButton
          label="−C"
          title="Delete Current Column"
          onClick={() => props.onCommand("deleteCol")}
        />
      </Show>

      <ToolbarDivider />

      {/* Attachments */}
      <ToolbarButton
        icon="i-carbon-attachment"
        title="Attachments"
        active={props.showAttachments || (props.attachmentCount ?? 0) > 0}
        onClick={() => props.onCommand("toggleAttachments")}
      />

      <ToolbarDivider />

      {/* Download */}
      <Popover>
        <Popover.Trigger
          as={(triggerProps: any) => (
            <button
              {...triggerProps}
              type="button"
              onMouseDown={(e: MouseEvent) => {
                e.preventDefault();
                triggerProps.onClick?.(e);
              }}
              title="Download document"
              class="toolbar-button p-1.5 rounded transition-colors duration-150 cursor-pointer text-secondary-body hover:text-body hover:bg-elevated active:bg-elevated"
            >
              <div class="i-carbon-download w-4 h-4" />
            </button>
          )}
        />
        <Popover.Portal>
          <Popover.Content class="mt-1 bg-surface border border-base rounded-lg shadow-lg z-50 py-1 min-w-[160px] animate-slide-down">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                props.onCommand("downloadMarkdown");
              }}
              class="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-body hover:bg-elevated transition-colors cursor-pointer"
            >
              <div class="i-carbon-document w-4 h-4" />
              Markdown
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                props.onCommand("downloadPdf");
              }}
              class="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-body hover:bg-elevated transition-colors cursor-pointer"
            >
              <div class="i-carbon-document-pdf w-4 h-4" />
              PDF
            </button>
          </Popover.Content>
        </Popover.Portal>
      </Popover>

      {/* Document settings button */}
      <Show when={props.documentMenu}>
        <ToolbarDivider />
        <Popover open={showDocMenu()} onOpenChange={setShowDocMenu}>
          <Popover.Trigger
            as={(triggerProps: any) => (
              <button
                {...triggerProps}
                type="button"
                onMouseDown={(e: MouseEvent) => {
                  e.preventDefault();
                  triggerProps.onClick?.(e);
                }}
                title="Document settings"
                class="toolbar-button p-1.5 rounded transition-colors duration-150 cursor-pointer text-secondary-body hover:text-body hover:bg-elevated active:bg-elevated"
              >
                <div class="i-carbon-settings w-4 h-4" />
              </button>
            )}
          />
          <Popover.Portal>
            <Popover.Content class="mt-1 mb-1 max-w-44 bg-surface border border-base rounded-lg shadow-lg z-50 py-1 animate-slide-down">
              <DocumentMenuContent
                {...props.documentMenu!}
                onClose={() => setShowDocMenu(false)}
              />
            </Popover.Content>
          </Popover.Portal>
        </Popover>
      </Show>
    </div>
  );
}
