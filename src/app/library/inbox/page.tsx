import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getUser } from "@/lib/auth";
import { listInbox } from "@/lib/inbox";
import { listProjects } from "@/lib/projects";
import { Shelves } from "../shelves";
import { InboxCard } from "./inbox-card";
import { InboxForm } from "./inbox-form";

export const metadata: Metadata = { title: "Inbox" };

const DAY = 24 * 60 * 60 * 1000;

/** How long a link has waited: "today", "yesterday", "3 weeks ago". */
function waited(since: Date) {
  const days = Math.floor((Date.now() - since.getTime()) / DAY);
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (days < 14) return format.format(-days, "day");
  if (days < 60) return format.format(-Math.floor(days / 7), "week");
  return format.format(-Math.floor(days / 30), "month");
}

async function Inbox() {
  const user = await getUser();
  if (!user) redirect("/sign-in?next=/library/inbox");

  const [projects, links] = await Promise.all([
    listProjects(user.id),
    listInbox(user.id),
  ]);
  const choices = projects
    .filter((p) => !p.archivedAt)
    .map((p) => ({ id: p.id, name: p.name }));
  const oldest = links.at(-1);

  return (
    <div className="wide grid gap-8 lg:grid-cols-[13rem_1fr]">
      <Shelves projects={projects} inbox={links.length} current="inbox" />

      <section className="min-w-0">
        <header className="mb-6 border-b-[1.5px] border-ink pb-5">
          <p className="label text-stamp">
            {links.length} waiting
            {oldest && ` · oldest added ${waited(oldest.createdAt)}`}
          </p>
          <h1 className="mt-2 text-5xl tracking-[-0.03em]">Inbox</h1>
          <p className="muted mt-2">
            Drop links here now and sort them later. Nothing is read or
            described until you keep it.
          </p>
        </header>

        <InboxForm />

        {links.length === 0 ? (
          <div className="mt-10 border-[1.5px] border-dashed border-ink-3 p-10 text-center">
            <p className="font-serif text-2xl">Nothing to sort</p>
            <p className="muted mt-1">
              Paste the links from your open tabs above, then close the tabs.
            </p>
          </div>
        ) : (
          <ul className="mt-6 space-y-3">
            {links.map((l) => (
              <InboxCard
                key={l.id}
                link={l}
                added={waited(l.createdAt)}
                projects={choices}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function InboxPage() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <Inbox />
    </Suspense>
  );
}
