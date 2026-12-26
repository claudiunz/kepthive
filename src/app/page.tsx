import Link from "next/link";
import { Suspense } from "react";
import { Feed } from "@/components/feed";
import { Thumb } from "@/components/thumb";
import { getUser } from "@/lib/auth";
import { followingFeed, latestFeed, searchItems } from "@/lib/feeds";
import { hubUrl, isLocal } from "@/lib/hub";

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

/** On your own copy: your library is here, and the hive is on the hub. */
function HubPanel({ hub }: { hub: string }) {
  const host = new URL(hub).host;
  const local = isLocal();
  return (
    <div className="border-[1.5px] border-ink bg-card shadow-[6px_6px_0_var(--kh-ink)]">
      <div className="flex items-center justify-between border-b-[1.5px] border-ink bg-honey px-5 py-3 font-mono text-xs uppercase tracking-[0.08em] text-[#17140f]">
        <span>{local ? "On this computer" : "Self-hosted"}</span>
        <span>The hive: {host}</span>
      </div>
      <div className="space-y-4 p-6">
        <p className="font-serif text-3xl leading-tight">
          This is your {local ? "local" : "own"} honey. The hive is at {host}.
        </p>
        <p className="text-ink-2">
          Honey is everything you save, and it's private. The hive is the public
          place where bees, the people here, share theirs. To share there or
          sync your honey, connect your {host} account in Settings.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link href="/honey" className="button">
            Your honey
          </Link>
          <a href={hub} className="button-outline">
            Open the hive ↗
          </a>
          <Link href="/settings" className="button-outline">
            Connect
          </Link>
        </div>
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
      <form className="mb-10 flex max-w-2xl border-[1.5px] border-ink bg-card shadow-[6px_6px_0_var(--kh-ink)]">
        <span className="label hidden items-center border-r-[1.5px] border-dashed border-rule px-4 sm:flex">
          Search
        </span>
        <input
          name="q"
          type="search"
          defaultValue={query}
          placeholder="What people kept, e.g. video editing"
          aria-label="Search"
          className="min-w-0 flex-1 bg-transparent px-4 py-4 text-base outline-none placeholder:text-ink-3"
        />
        <button
          type="submit"
          className="border-l-[1.5px] border-ink bg-stamp px-5 font-mono text-xs uppercase tracking-[0.08em] text-white"
        >
          Find
        </button>
      </form>

      {query ? (
        <Results query={query} />
      ) : (
        <>
          {user && (
            <nav className="mb-6 flex gap-6 border-b border-rule">
              <Link
                href="/"
                className={`masthead-link -mb-px ${following ? "masthead-link-active" : ""}`}
              >
                Following
              </Link>
              <Link
                href="/?tab=latest"
                className={`masthead-link -mb-px ${following ? "" : "masthead-link-active"}`}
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
                ? "Nothing yet. Follow bees and cells to fill your feed."
                : "Nothing shared yet."
            }
          />
        </>
      )}
    </>
  );
}

const PRINCIPLES = [
  {
    no: "01",
    title: "Save from anywhere",
    body: "A link, a caption or a screenshot. Kepthive reads the page and files it.",
  },
  {
    no: "02",
    title: "One page per thing",
    body: "Five reels about the same tool become one item with five reviews.",
  },
  {
    no: "03",
    title: "See what others kept",
    body: "What people tried, kept or dropped, and why.",
  },
];

/** Three specimen cards, fanned out like they were just pulled from a file. */
function Specimens() {
  const tilt = [
    "rotate-[3deg] translate-x-14",
    "-rotate-[2deg]",
    "rotate-[1.5deg] translate-x-8",
  ];
  return (
    <div aria-hidden="true" className="relative hidden lg:block">
      <div className="flex flex-col gap-0 pt-2">
        {PRINCIPLES.map((p, i) => (
          <div
            key={p.no}
            className={`relative -mb-3 w-80 border-[1.5px] border-ink bg-card p-5 shadow-[0_18px_30px_-18px_rgb(23_20_15/0.45)] ${tilt[i]}`}
          >
            <div className="label flex justify-between border-b border-dashed border-rule pb-2.5">
              <span>Nº KH-{p.no}</span>
              <span>Principle</span>
            </div>
            <p className="mt-3 font-serif text-[26px] leading-[1.05]">
              {p.title}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">{p.body}</p>
            {i === 1 && (
              <span className="stamp absolute -top-3 right-4 bg-card text-sm">
                Kept
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <div className="wide">
      <section className="grid gap-12 pb-14 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <p className="label flex items-center gap-4">
            <span className="h-[1.5px] w-10 bg-ink" />
            The hive: where bees share their honey
          </p>
          <h1 className="mt-6 text-6xl leading-[0.92] tracking-[-0.035em] sm:text-8xl">
            What people
            <br />
            actually <span className="highlight">kept</span>
            <span className="text-stamp">.</span>
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-relaxed text-ink-2">
            Not what was liked, or saved and forgotten. What people tried, kept
            or dropped, and why. What you save is your honey. Share some with
            the hive, and follow other bees, or a cell, which is a topic, to see
            what they keep.
          </p>
        </div>
        <Specimens />
      </section>
      <div className="max-w-3xl">
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <Home searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
