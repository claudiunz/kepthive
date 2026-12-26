import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getUser } from "@/lib/auth";
import { listProjects } from "@/lib/projects";
import { listTags } from "@/lib/saves";
import { QuickSave } from "./quick-save";

export const metadata: Metadata = { title: "Save" };

/*
 * Where "save from anywhere" lands: the bookmarklet, the Android share sheet
 * and an iOS Shortcut all open /save?url=…&title=…&text=…. Nothing is saved
 * until you press Save, so a page that opens this link can't add to your
 * library on its own.
 */

const param = (v: string | string[] | undefined) =>
  (typeof v === "string" ? v : "").trim();

/** Share sheets often send the link inside the text, not as the url. */
function linkAndNote(url: string, title: string, text: string) {
  if (url) return { url, note: text };
  const found = text.match(/https?:\/\/\S+/)?.[0] ?? "";
  // Leave out the link, and a title the app repeated, from the note.
  const note = text.replace(found, "").replace(title, "").trim();
  return { url: found, note };
}

async function Save({ searchParams }: PageProps<"/save">) {
  const query = await searchParams;
  const user = await getUser();
  if (!user) {
    const here = new URLSearchParams(
      Object.entries(query).map(([k, v]) => [k, param(v)]),
    );
    redirect(`/sign-in?next=${encodeURIComponent(`/save?${here}`)}`);
  }

  const title = param(query.title);
  const { url, note } = linkAndNote(param(query.url), title, param(query.text));
  const [allProjects, tags] = await Promise.all([
    listProjects(user.id),
    listTags(user.id),
  ]);
  const projects = allProjects.filter((p) => !p.archivedAt);

  return (
    <QuickSave
      url={url}
      title={title}
      note={note}
      projects={projects.map((p) => ({ id: p.id, name: p.name }))}
      tags={tags}
    />
  );
}

export default function SavePage(props: PageProps<"/save">) {
  return (
    <div className="mx-auto max-w-lg">
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Save {...props} />
      </Suspense>
    </div>
  );
}
