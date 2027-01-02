import type { JSX } from "~/lib/editorEffects";

interface PopoverItemProps {
  onClick: (e: MouseEvent) => void;
  children: JSX.Element;
}

const PopoverItem = ({ onClick, children }: PopoverItemProps) => {
  return (
    <button
      onClick={onClick}
      class="w-full px-3 py-2 text-left text-sm text-secondary-body hover:bg-neutral-600 transition-colors flex items-center gap-2 cursor-pointer"
    >
      {children}
    </button>
  );
};

export default PopoverItem;
