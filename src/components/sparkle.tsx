/** Marks what the AI does. Outlined in light mode, where honey alone is faint. */
export function Sparkle() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-3.5 shrink-0 fill-honey stroke-ink stroke-[1.5] group-hover/ai:fill-current group-hover/ai:stroke-current dark:stroke-honey"
    >
      <path d="M10 3l2.2 5.8L18 11l-5.8 2.2L10 19l-2.2-5.8L2 11l5.8-2.2zM19 14.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" />
    </svg>
  );
}
