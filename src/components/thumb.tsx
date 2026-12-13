/** An item's preview image, or the first letter of its site when it has none. */
export function Thumb({
  imageUrl,
  domain,
  className = "size-16",
}: {
  imageUrl: string | null;
  domain: string;
  className?: string;
}) {
  const box = `${className} shrink-0 overflow-hidden rounded-lg bg-stone-100 dark:bg-neutral-800`;

  if (imageUrl)
    return (
      // Preview images come from any site, so next/image's allow list doesn't fit.
      // biome-ignore lint/performance/noImgElement: remote images from any host
      <img
        src={imageUrl}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        className={`${box} object-cover`}
      />
    );

  return (
    <div
      aria-hidden="true"
      className={`${box} flex items-center justify-center text-lg font-semibold uppercase text-stone-400 dark:text-neutral-500`}
    >
      {domain.replace(/^www\./, "").charAt(0)}
    </div>
  );
}
