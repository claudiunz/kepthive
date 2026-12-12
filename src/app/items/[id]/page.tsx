import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Feed } from "@/components/feed";
import { getUser } from "@/lib/auth";
import { getItem } from "@/lib/feeds";
import { getSave } from "@/lib/saves";
import { saveItemAction } from "../../actions";
import { ContributeForm } from "./contribute-form";

type Props = PageProps<"/items/[id]">;

async function load(params: Props["params"]) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const user = await getUser();
  const saved = user ? await getSave(user.id, id) : null;
  const found = await getItem(id, user?.id, !!saved);
  return found && { ...found, user, saved };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load(params);
  return found
    ? { title: found.item.title, description: found.item.summary }
    : {};
}

async function ItemDetails({ params }: Pick<Props, "params">) {
  const found = await load(params);
  if (!found) notFound();
  const { item, category, contributions, mentions, mentionedIn, user, saved } =
    found;
  const picks = contributions.filter((c) => c.contribution.kind === "pick");
  const others = contributions
    .filter((c) => c.contribution.kind !== "pick")
    .sort((a, b) => b.votes - a.votes);

  return (
    <article>
      <header className="mb-8">
        <p className="muted">
          <Link href={`/c/${category.slug}`}>{category.name}</Link> ·{" "}
          {item.type}
        </p>
        <h1 className="mt-1 text-2xl font-semibold">{item.title}</h1>
        <p className="my-2">{item.summary}</p>
        {(item.authors.length > 0 || item.published || item.doi) && (
          <p className="muted mb-2">
            {[item.authors.join(", "), item.published, item.publisher]
              .filter(Boolean)
              .join(" · ")}
            {item.doi && (
              <>
                {" · "}
                <a href={`https://doi.org/${item.doi}`} className="underline">
                  doi:{item.doi}
                </a>
              </>
            )}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="underline"
          >
            {item.domain}
          </a>
          {picks.length > 0 && (
            <span className="muted">Kept by {picks.length}</span>
          )}
          {user && !saved && (
            <form action={saveItemAction.bind(null, item.id, null)}>
              <button type="submit" className="button-outline">
                Save
              </button>
            </form>
          )}
          {saved && <span className="muted">In your library</span>}
        </div>
      </header>

      {mentions.length > 0 && (
        <section className="mb-6 text-sm">
          <h2 className="mb-1 font-medium">About</h2>
          {mentions.map((m) => (
            <Link key={m.id} href={`/items/${m.id}`} className="mr-3 underline">
              {m.title}
            </Link>
          ))}
        </section>
      )}
      {mentionedIn.length > 0 && (
        <section className="mb-6 text-sm">
          <h2 className="mb-1 font-medium">Found in</h2>
          {mentionedIn.map((m) => (
            <Link key={m.id} href={`/items/${m.id}`} className="mr-3 underline">
              {m.title}
            </Link>
          ))}
        </section>
      )}

      {user && <ContributeForm itemId={item.id} />}

      <h2 className="mb-3 mt-8 font-medium">Reviews, tips and guides</h2>
      <Feed
        entries={others}
        showItem={false}
        empty="None yet. Be the first to share."
      />

      {picks.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 font-medium">Kept by</h2>
          <Feed entries={picks} showItem={false} empty="" />
        </>
      )}
    </article>
  );
}

export default function ItemPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <ItemDetails params={params} />
    </Suspense>
  );
}
