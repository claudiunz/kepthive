import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { categoryTree } from "@/lib/categories";

export const metadata: Metadata = { title: "Categories" };

async function Tree() {
  const tree = await categoryTree();
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {tree.map((parent) => (
        <li key={parent.id} className="card">
          <Link href={`/c/${parent.slug}`} className="font-medium">
            {parent.name}
          </Link>
          <p className="mt-1 text-sm">
            {parent.children.map((child, i) => (
              <span key={child.id}>
                {i > 0 && " · "}
                <Link
                  href={`/c/${child.slug}`}
                  className="muted hover:underline"
                >
                  {child.name}
                </Link>
              </span>
            ))}
          </p>
        </li>
      ))}
    </ul>
  );
}

export default function CategoriesPage() {
  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Categories</h1>
        <Link href="/categories/suggest" className="muted underline">
          Suggest a category
        </Link>
      </div>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Tree />
      </Suspense>
    </>
  );
}
