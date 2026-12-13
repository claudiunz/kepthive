import Link from "next/link";
import { Suspense } from "react";
import { Feed } from "@/components/feed";
import { Thumb } from "@/components/thumb";
import { getUser } from "@/lib/auth";
import { followingFeed, latestFeed, searchItems } from "@/lib/feeds";
import { hubUrl } from "@/lib/sync";

async function Results({ query }: { query: string }) {
  const items = await searchItems(query);
  if (items.length === 0) return <p className="muted">Nothing found.</p>;

  return (
    <ul className="space-y-3">
      {items.map(({ item, category, contributions, rating }) => (
        <li key={item.id}>
          <Link
            href={`/items/${item.id}`}
            className="card card-link flex gap-4"
          >
            <Thumb imageUrl={item.imageUrl} domain={item.domain} />
            <div className="min-w-0">
              <h2 className="font-medium leading-snug">{item.title}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-stone-600 dark:text-neutral-300">
                {item.summary}
              </p>
              <p className="muted mt-1 text-xs">
                {category.name} · {item.domain} · {contributions} shared
                {rating && ` · ★ ${Number(rating).toFixed(1)}`}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** On a self-hosted instance, the community is on the hub. */
function HubPanel({ hub }: { hub: string }) {
  const host = new URL(hub).host;
  return (
    <div className="card space-y-3 p-6">
      <p className="font-medium">
        This is your own Kepthive. The community lives at {host}.
      </p>
      <p className="muted">
        Your library stays here. What you share publicly, and what others keep,
        review and recommend, is at {host}. Connect your account there in
        Settings to sync your saves and share.
      </p>
      <div className="flex flex-wrap gap-2">
        <a href={hub} className="button">
          Open {host} ↗
        </a>
        <Link href="/library" className="button-outline">
          Your library
        </Link>
        <Link href="/settings" className="button-outline">
          Connect
        </Link>
      </div>
    </div>
  );
}

async function Home({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const hub = hubUrl();
  if (hub) return <HubPanel hub={hub} />;

  const { q, tab } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const user = await getUser();
  const following = user && tab !== "latest";

  return (
    <>
      <form className="mb-8">
        <input
          name="q"
          type="search"
          defaultValue={query}
          placeholder="Search what people kept, e.g. video editing"
          aria-label="Search"
          className="input py-3 text-base"
        />
      </form>

      {query ? (
        <Results query={query} />
      ) : (
        <>
          {user && (
            <nav className="mb-4 inline-flex gap-1 rounded-lg bg-stone-100 p-1 dark:bg-neutral-900">
              <Link
                href="/"
                className={`nav-item ${following ? "nav-item-active bg-white dark:bg-neutral-800" : ""}`}
              >
                Following
              </Link>
              <Link
                href="/?tab=latest"
                className={`nav-item ${following ? "" : "nav-item-active bg-white dark:bg-neutral-800"}`}
              >
                Latest
              </Link>
            </nav>
          )}
          <Feed
            entries={
              following ? await followingFeed(user.id) : await latestFeed()
            }
            empty={
              following
                ? "Nothing yet. Follow people and categories to fill your feed."
                : "Nothing shared yet."
            }
          />
        </>
      )}
    </>
  );
}

export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <>
      <section className="py-10">
        <h1 className="text-4xl font-semibold tracking-tight">
          Everything you kept,
          <br />
          in <span className="text-accent">one hive</span>.
        </h1>
        <p className="mt-3 max-w-xl text-stone-600 dark:text-neutral-400">
          Save posts, pages and tools from anywhere. Follow people and topics to
          see what they keep.
        </p>
      </section>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Home searchParams={searchParams} />
      </Suspense>
    </>
  );
}
