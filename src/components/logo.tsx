/** The mark: a hive cell with a wide bookmark ribbon laid through it, the thing you kept. */
export function LogoMark({
  className = "h-9 w-9",
  inverted = false,
}: {
  className?: string;
  // On an always-dark panel: a paper cell instead of an ink one.
  inverted?: boolean;
}) {
  const cell = inverted ? "fill-[#f1ebdf]" : "fill-ink";
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path d="M50 4 89.8 27v46L50 96 10.2 73V27Z" className={cell} />
      {/* The ribbon follows the cell's top edges; its notch meets the centre, on the lines of the lower rhombus. */}
      <path d="M32 14.4 50 4l18 10.4v46L50 50l-18 10.4Z" className="fill-stamp" />
    </svg>
  );
}
