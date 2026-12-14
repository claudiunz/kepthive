import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { categoryTree } from "@/lib/categories";

export const metadata: Metadata = { title: "Categories" };

/** Each top-level category is a drawer in the card catalogue; "Other" goes last. */
async function Drawers() {
  const tree = await categoryTree();
  const drawers = [
    ...tree.filter((c) => c.slug !== "other"),
    ...tree.filter((c) => c.slug === "other"),
  ];
  return (
    <ul className="grid border-t-[1.5px] border-l-[1.5px] border-ink sm:grid-cols-2 lg:grid-cols-4">
      {drawers.map((parent, i) => (
        <li
          key={parent.id}
          className={`group relative border-r-[1.5px] border-b-[1.5px] border-ink p-5 transition-colors hover:bg-honey-soft ${
            parent.slug === "other"
              ? "bg-[repeating-linear-gradient(-45deg,transparent_0_8px,var(--kh-paper-2)_8px_9px)]"
              : ""
          }`}
        >
          <p className="label">Drawer {String(i + 1).padStart(2, "0")}</p>
          <Link
            href={`/c/${parent.slug}`}
            className="mt-3 block border-[1.5px] border-ink bg-card px-3.5 py-3 font-serif text-2xl leading-[1.05] transition-[transform,box-shadow] after:absolute after:inset-0 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 group-hover:shadow-[5px_5px_0_var(--kh-stamp)]"
          >
            {parent.name}
          </Link>
          {parent.children.length > 0 && (
            <ul className="relative z-10 mt-3.5 flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-ink-2">
              {parent.children.map((child) => (
                <li key={child.id}>
                  <Link
                    href={`/c/${child.slug}`}
                    className="hover:text-ink hover:underline"
                  >
                    <span className="text-ink-3">→ </span>
                    {child.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function CategoriesPage() {
  return (
    <div className="wide">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="label text-stamp">The card catalogue</p>
          <h1 className="mt-4 text-6xl tracking-[-0.035em] sm:text-7xl">
            Categories
          </h1>
          <p className="mt-4 max-w-xl text-ink-2">
            Everything people keep is filed in one of these drawers. Open one to
            see what's inside, or follow it to see new keeps first.
          </p>
        </div>
        <Link href="/categories/suggest" className="button-outline">
          + Suggest a category
        </Link>
      </div>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Drawers />
      </Suspense>
    </div>
  );
}
