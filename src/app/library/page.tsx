import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SAVE_STATUSES } from "@/db/schema";
import { getUser } from "@/lib/auth";
import { STATUS_LABELS } from "@/lib/labels";
import { listSaves } from "@/lib/saves";
import { removeSaveAction, saveItemAction, updateSaveAction } from "../actions";
import { SaveForm } from "./save-form";

export const metadata: Metadata = { title: "Library" };

async function Library() {
  const user = await getUser();
  if (!user) redirect("/sign-in");

  const saves = await listSaves(user.id);
  if (saves.length === 0) {
    return (
      <p className="muted">Nothing saved yet. Save a post or link above.</p>
    );
  }

  return (
    <ul className="space-y-3">
      {saves.map(({ save, item, category, mentions }) => (
        <li key={save.id} className="card">
          <Link href={`/items/${item.id}`} className="font-medium">
            {item.title}
          </Link>
          <p className="my-1 text-sm">{item.summary}</p>
          <p className="muted">
            {category.name} · {item.domain}
          </p>

          {mentions.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="muted">About:</span>
              {mentions.map((m) =>
                m.saved ? (
                  <Link
                    key={m.id}
                    href={`/items/${m.id}`}
                    className="underline"
                  >
                    {m.title}
                  </Link>
                ) : (
                  <form key={m.id} action={saveItemAction.bind(null, m.id)}>
                    <button type="submit" className="underline">
                      + {m.title}
                    </button>
                  </form>
                ),
              )}
            </div>
          )}

          <form
            action={updateSaveAction.bind(null, save.id)}
            className="mt-3 space-y-2"
          >
            <div className="flex gap-2">
              <select
                name="status"
                defaultValue={save.status}
                className="input w-auto"
              >
                {SAVE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
              <input
                name="tags"
                defaultValue={save.tags.join(", ")}
                placeholder="Tags, comma separated"
                className="input"
              />
            </div>
            <textarea
              name="note"
              rows={2}
              defaultValue={save.note ?? ""}
              placeholder="Private note, only you can see it"
              className="input"
            />
            <div className="flex items-center justify-between">
              <Link href={`/items/${item.id}`} className="muted underline">
                Share publicly
              </Link>
              <div className="flex gap-2">
                <button
                  type="submit"
                  formAction={removeSaveAction.bind(null, save.id)}
                  className="muted px-2"
                >
                  Remove
                </button>
                <button type="submit" className="button">
                  Update
                </button>
              </div>
            </div>
          </form>
        </li>
      ))}
    </ul>
  );
}

export default function LibraryPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Library</h1>
      <SaveForm />
      <div className="mt-8">
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <Library />
        </Suspense>
      </div>
    </>
  );
}
