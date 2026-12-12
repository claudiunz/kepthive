import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ToolMeta } from "@/components/tool-meta";
import { STATUSES } from "@/db/schema";
import { getUser } from "@/lib/auth";
import { STATUS_LABELS } from "@/lib/labels";
import { listSaves } from "@/lib/saves";
import { removeTool, reviewTool } from "../actions";
import { SaveForm } from "./save-form";

export const metadata: Metadata = { title: "My library" };

async function Library() {
  const user = await getUser();
  if (!user) redirect("/sign-in");

  const saves = await listSaves(user.id);
  if (saves.length === 0) {
    return <p className="muted">Nothing saved yet. Share a post above.</p>;
  }

  return (
    <ul className="space-y-3">
      {saves.map(({ save, tool }) => (
        <li key={save.id} className="card">
          <a
            href={tool.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium"
          >
            {tool.name}
          </a>
          <p className="my-1 text-sm">{tool.summary}</p>
          <ToolMeta {...tool} />

          <form
            action={reviewTool.bind(null, save.id)}
            className="mt-3 space-y-2"
          >
            <div className="flex gap-2">
              <select
                name="status"
                defaultValue={save.status}
                className="input w-auto"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
              <select
                name="rating"
                defaultValue={save.rating ?? ""}
                className="input w-auto"
              >
                <option value="">No rating</option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {"★".repeat(n)}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              name="note"
              rows={2}
              defaultValue={save.note ?? ""}
              placeholder="What did you use it for? Would you recommend it?"
              className="input"
            />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm">
                <input
                  name="isPublic"
                  type="checkbox"
                  defaultChecked={save.isPublic}
                />
                Share my review publicly
              </label>
              <div className="flex gap-2">
                <button
                  type="submit"
                  formAction={removeTool.bind(null, save.id)}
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
      <h1 className="mb-4 text-2xl font-semibold">My library</h1>
      <SaveForm />
      <div className="mt-8">
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <Library />
        </Suspense>
      </div>
    </>
  );
}
