import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getUser, isModerator } from "@/lib/auth";
import { pendingCategories } from "@/lib/categories";
import { reviewCategoryAction } from "../../actions";

export const metadata: Metadata = { title: "Category suggestions" };

async function Pending() {
  if (!isModerator(await getUser())) notFound();
  const pending = await pendingCategories();
  if (pending.length === 0)
    return <p className="muted">No suggestions to review.</p>;

  return (
    <ul className="space-y-3">
      {pending.map((c) => (
        <li key={c.id} className="card">
          <p className="font-medium">{c.name}</p>
          <p className="muted">{c.slug}</p>
          <p className="mt-2 whitespace-pre-line text-sm">{c.description}</p>
          <form
            action={reviewCategoryAction.bind(null, c.id, true)}
            className="mt-3 flex gap-2"
          >
            <input
              name="reason"
              placeholder="Reason (optional)"
              className="input"
            />
            <button
              type="submit"
              formAction={reviewCategoryAction.bind(null, c.id, false)}
              className="button-outline"
            >
              Reject
            </button>
            <button type="submit" className="button">
              Approve
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}

export default function AdminCategoriesPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Category suggestions</h1>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Pending />
      </Suspense>
    </>
  );
}
