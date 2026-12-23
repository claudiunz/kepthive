import Link from "next/link";
import type { listProjects } from "@/lib/projects";
import { ProjectForm } from "./project-form";

function NavItem({
  href,
  active,
  count,
  children,
}: {
  href: string;
  active: boolean;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={`nav-item ${active ? "nav-item-active" : ""}`}>
      <span className="truncate">{children}</span>
      {count !== undefined && (
        <span className="text-xs opacity-60">{count}</span>
      )}
    </Link>
  );
}

/** The library's side menu: the Inbox, the general library and your projects. */
export function Shelves({
  projects,
  inbox,
  current,
}: {
  projects: Awaited<ReturnType<typeof listProjects>>;
  // How many links and notes are waiting in the Inbox.
  inbox: number;
  // "inbox", "general", "all" or a project's id (its slug could be "inbox").
  current: string;
}) {
  const active = projects.filter((p) => !p.archivedAt);
  const archived = projects.filter((p) => p.archivedAt);

  return (
    <aside className="min-w-0 lg:sticky lg:top-6 lg:self-start">
      <p className="label mb-3 hidden px-3 lg:block">Your shelves</p>
      <nav className="-mx-1 flex gap-1 overflow-x-auto pb-1 lg:mx-0 lg:flex-col lg:overflow-visible">
        <NavItem
          href="/library/inbox"
          active={current === "inbox"}
          count={inbox || undefined}
        >
          Inbox
        </NavItem>
        <NavItem href="/library" active={current === "general"}>
          General
        </NavItem>
        {active.map((p) => (
          <NavItem
            key={p.id}
            href={`/library?project=${p.slug}`}
            active={current === p.id}
            count={p.saves + p.notes}
          >
            {p.name}
          </NavItem>
        ))}
        <NavItem href="/library?project=all" active={current === "all"}>
          All
        </NavItem>
      </nav>

      {archived.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="muted cursor-pointer px-3">
            Archived ({archived.length})
          </summary>
          <div className="mt-1 flex flex-col gap-1">
            {archived.map((p) => (
              <NavItem
                key={p.id}
                href={`/library?project=${p.slug}`}
                active={current === p.id}
              >
                {p.name}
              </NavItem>
            ))}
          </div>
        </details>
      )}

      <details className="mt-3 text-sm">
        <summary className="muted cursor-pointer list-none px-3 hover:text-stone-900 dark:hover:text-neutral-100">
          + New project
        </summary>
        <ProjectForm />
      </details>
    </aside>
  );
}
