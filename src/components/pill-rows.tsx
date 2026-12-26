import { Children, type ReactNode } from "react";

/** Labelled rows of pills, e.g. an item's cells and mentions, lined up. */
export function PillRows({
  children,
  className = "my-3",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <dl
      className={`grid grid-cols-[fit-content(45%)_1fr] items-baseline gap-x-3 gap-y-2 text-sm empty:hidden ${className}`}
    >
      {children}
    </dl>
  );
}

/** One row, left out when it has no pills. */
export function PillRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  if (!Children.toArray(children).length) return null;
  return (
    <>
      <dt className="muted">{label}:</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-2">{children}</dd>
    </>
  );
}
