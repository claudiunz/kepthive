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
      {/* The ribbon follows the cell's top edge and ends in a notch above its bottom. */}
      <path d="M36 12.1 50 4l14 8.1V82l-14-9.5L36 82Z" className="fill-stamp" />
    </svg>
  );
}
