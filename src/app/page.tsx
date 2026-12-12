import Link from "next/link";
import { Suspense } from "react";
import { Feed } from "@/components/feed";
import { getUser } from "@/lib/auth";
import { followingFeed, latestFeed, searchItems } from "@/lib/feeds";

async function Results({ query }: { query: string }) {
  const items = await searchItems(query);
  if (items.length === 0) return <p className="muted">Nothing found.</p>;

  return (
    <ul className="space-y-3">
      {items.map(({ item, category, contributions, rating }) => (
        <li key={item.id}>
          <Link
            href={`/items/${item.id}`}
            className="card block hover:border-neutral-400"
          >
            <h2 className="font-medium">{item.title}</h2>
            <p className="my-1 text-sm">{item.summary}</p>
            <p className="muted">
              {category.name} · {item.domain} · {contributions} shared
              {rating && ` · ★ ${Number(rating).toFixed(1)}`}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Home({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { q, tab } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const user = await getUser();
  const following = user && tab !== "latest";

  return (
    <>
      <form className="mb-6">
        <input
          name="q"
          type="search"
          defaultValue={query}
          placeholder="Search what people kept, e.g. video editing"
          className="input"
        />
      </form>

      {query ? (
        <Results query={query} />
      ) : (
        <>
          {user && (
            <nav className="mb-4 flex gap-4 text-sm">
              <Link href="/" className={following ? "font-semibold" : "muted"}>
                Following
              </Link>
              <Link
                href="/?tab=latest"
                className={following ? "muted" : "font-semibold"}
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
      <section className="py-8">
        <h1 className="text-3xl font-semibold">
          Everything you kept, in one hive.
        </h1>
        <p className="muted mt-2">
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
