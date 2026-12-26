import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CommunityFinds, FindsList } from "@/components/community-finds";
import { DangerNotice, ReportedNotice } from "@/components/danger-notice";
import { DescribeButton } from "@/components/describe-button";
import { Feed } from "@/components/feed";
import { FullNote } from "@/components/full-note";
import { ReportButton } from "@/components/report-button";
import { canUseAi } from "@/lib/ai";
import { getUser } from "@/lib/auth";
import { categoryTree } from "@/lib/categories";
import { describeLater } from "@/lib/describing";
import { getItem } from "@/lib/feeds";
import { relatedTo } from "@/lib/related";
import { reportedAmong } from "@/lib/reports";
import { getSave } from "@/lib/saves";
import { checkLater, dangerIn, dangerousAmong, hostsOf } from "@/lib/sites";
import { hubUrl } from "@/lib/sync";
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
    ? {
        title: found.saved?.title ?? found.item.title,
        description: found.item.summary,
      }
    : {};
}

async function ItemDetails({ params }: Pick<Props, "params">) {
  const found = await load(params);
  if (!found) notFound();
  const { item, topics, contributions, mentions, mentionedIn, user, saved } =
    found;
  const title = saved?.title ?? item.title;
  const danger = dangerIn(await dangerousAmong(hostsOf(item)), item);
  checkLater(hostsOf(item));
  const reported =
    user !== null && (await reportedAmong(user.id, [item.id])).size > 0;
  const warned = danger !== null || reported;
  // A link shared from another instance, not described yet: try again now.
  if (!item.describedAt && !danger) describeLater(item.id);
  const hub = hubUrl();
  // On the hub, the hive is right here: show it to everyone.
  const finds = hub ? [] : await relatedTo([item.id]);
  const picks = contributions.filter((c) => c.contribution.kind === "pick");
  const others = contributions
    .filter((c) => c.contribution.kind !== "pick")
    .sort((a, b) => b.votes - a.votes);

  return (
    <article>
      <header className="mb-8">
        {warned && (
          <div className="mb-6">
            {danger ? (
              <DangerNotice host={danger} />
            ) : (
              <ReportedNotice itemId={item.id} />
            )}
          </div>
        )}
        {item.imageUrl && !warned && (
          // biome-ignore lint/performance/noImgElement: remote images from any host
          <img
            src={item.imageUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="mb-6 aspect-[2/1] w-full border-[1.5px] border-ink bg-paper-2 object-cover"
          />
        )}
        <p className="flex flex-wrap items-center gap-2">
          {topics.map((t) => (
            <Link key={t.slug} href={`/c/${t.slug}`} className="pill">
              {t.name}
            </Link>
          ))}
          <span className="muted">{item.type}</span>
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="my-3 text-stone-700 dark:text-neutral-300">
          {item.describedAt || danger
            ? item.summary
            : "Describing this link… Check back in a minute."}
        </p>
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
          {!warned && (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="button-outline"
            >
              Open {item.domain.replace(/^www\./, "")} ↗
            </a>
          )}
          {picks.length > 0 && (
            <span className="muted">Kept by {picks.length}</span>
          )}
          {user && !saved && (
            <form action={saveItemAction.bind(null, item.id, null)}>
              <button type="submit" className="button">
                Save
              </button>
            </form>
          )}
          {saved && (
            <Link href="/library" className="pill">
              ✓ In your library
            </Link>
          )}
          {saved && !warned && (await canUseAi(saved.userId)) && (
            <DescribeButton itemId={item.id} />
          )}
          {user && !warned && <ReportButton itemId={item.id} />}
        </div>
      </header>

      {saved?.note && (
        <section className="mb-6">
          <h2 className="mb-2 font-medium">Your note</h2>
          <FullNote>{saved.note}</FullNote>
          <p className="muted mt-1">Only you can see it.</p>
        </section>
      )}

      {mentions.length > 0 && (
        <section className="mb-6 text-sm">
          <h2 className="mb-1 font-medium">About</h2>
          {mentions.map((m) => (
            <Link key={m.id} href={`/items/${m.id}`} className="pill mr-2 mb-2">
              {m.title}
            </Link>
          ))}
        </section>
      )}
      {mentionedIn.length > 0 && (
        <section className="mb-6 text-sm">
          <h2 className="mb-1 font-medium">Found in</h2>
          {mentionedIn.map((m) => (
            <Link key={m.id} href={`/items/${m.id}`} className="pill mr-2 mb-2">
              {m.title}
            </Link>
          ))}
        </section>
      )}

      {hub
        ? saved && (
            <section className="mb-6">
              <h2 className="mb-2 font-medium">What others kept with it</h2>
              <CommunityFinds
                scope={{ itemId: item.id }}
                projectId={saved.projectId}
                hub={new URL(hub).host}
              />
            </section>
          )
        : finds.length > 0 && (
            <section className="mb-6">
              <h2 className="mb-2 font-medium">What others kept with it</h2>
              <FindsList
                items={finds}
                projectId={saved?.projectId}
                canSave={!!user}
                alongside="this"
              />
            </section>
          )}

      {user && !warned && (
        <ContributeForm
          // Start again from the new topics when they change.
          key={topics.map((t) => t.slug).join()}
          itemId={item.id}
          hub={hub && new URL(hub).host}
          categories={await categoryTree()}
          topics={topics.map((t) => t.slug)}
        />
      )}
      {hub && (
        <p className="muted mt-3">
          <a
            href={`${hub}/?q=${encodeURIComponent(item.title)}`}
            className="underline"
          >
            See what others say on {new URL(hub).host} ↗
          </a>
        </p>
      )}

      {(others.length > 0 || !warned) && (
        <>
          <h2 className="mb-3 mt-8 font-medium">Reviews, tips and guides</h2>
          <Feed
            entries={others}
            showItem={false}
            viewerId={user?.id}
            empty="None yet. Be the first to share."
          />
        </>
      )}

      {picks.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 font-medium">Kept by</h2>
          <Feed entries={picks} showItem={false} viewerId={user?.id} empty="" />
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
