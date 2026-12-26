import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import { Feed } from "@/components/feed";
import { FollowButton } from "@/components/follow-button";
import { getUser } from "@/lib/auth";
import { categoryTree, currentSlug, getCategory } from "@/lib/categories";
import { categoryFeed, mostKept } from "@/lib/feeds";

type Props = PageProps<"/c/[...slug]">;

const slugOf = async (params: Props["params"]) => (await params).slug.join("/");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await getCategory(await slugOf(params));
  return found ? { title: found.name } : {};
}

async function TopicNews({ params }: Pick<Props, "params">) {
  const slug = await slugOf(params);
  // Renamed topics keep their old links working.
  if (currentSlug(slug) !== slug) permanentRedirect(`/c/${currentSlug(slug)}`);
  const found = await getCategory(slug);
  if (!found) notFound();

  const [user, feed, top, tree] = await Promise.all([
    getUser(),
    categoryFeed(found.id),
    mostKept(found.id),
    categoryTree(),
  ]);

  const inside = tree.find((c) => c.id === found.id)?.children ?? [];

  return (
    <>
      <header className="mb-10 flex flex-wrap items-end justify-between gap-4 border-b-[1.5px] border-ink pb-6">
        <div>
          <p className="label text-stamp">Cell</p>
          <h1 className="mt-3 text-5xl tracking-[-0.03em]">{found.name}</h1>
        </div>
        <FollowButton type="category" id={found.id} viewerId={user?.id} />
      </header>

      {inside.length > 0 && (
        <nav aria-label="Cells inside" className="mb-8 flex flex-wrap gap-2">
          {inside.map((child) => (
            <Link key={child.id} href={`/c/${child.slug}`} className="pill">
              {child.name}
            </Link>
          ))}
        </nav>
      )}

      {top.length > 0 && (
        <section className="mb-8">
          <h2 className="label mb-3">Most kept this month</h2>
          <ol className="list-decimal space-y-1 pl-5 font-serif text-lg marker:font-mono marker:text-xs marker:text-ink-3">
            {top.map(({ item, picks }) => (
              <li key={item.id}>
                <Link href={`/items/${item.id}`}>{item.title}</Link>{" "}
                <span className="label">· {picks} kept</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <h2 className="label mb-3">New</h2>
      <Feed entries={feed} empty="Nothing shared in this cell yet." />
    </>
  );
}

export default function TopicPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <TopicNews params={params} />
    </Suspense>
  );
}
