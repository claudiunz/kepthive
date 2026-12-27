import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CommunityFinds, FindsList } from "@/components/community-finds";
import {
  DangerNotice,
  RefusedNotice,
  ReportedNotice,
} from "@/components/danger-notice";
import { DescribeButton } from "@/components/describe-button";
import { EditSave } from "@/components/edit-save";
import { Feed } from "@/components/feed";
import { Markdown } from "@/components/markdown";
import { MentionPills } from "@/components/mention-pills";
import { PillRow, PillRows } from "@/components/pill-rows";
import { ReportButton } from "@/components/report-button";
import { SignInLink } from "@/components/sign-in-link";
import { SummariseButton } from "@/components/summarise-button";
import { canUseAi } from "@/lib/ai";
import { getUser } from "@/lib/auth";
import { categoryTree } from "@/lib/categories";
import { describeLater } from "@/lib/describing";
import { getItem } from "@/lib/feeds";
import { typeLabel } from "@/lib/labels";
import { listProjects } from "@/lib/projects";
import { relatedTo } from "@/lib/related";
import { reportedAmong } from "@/lib/reports";
import { getSave, getSummary, listMentions, listTags } from "@/lib/saves";
import {
  checkLater,
  dangerIn,
  hostsOf,
  isAdult,
  problemsAmong,
  refusedIn,
} from "@/lib/sites";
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
  const type = typeLabel(item.type);
  const problems = await problemsAmong(hostsOf(item));
  const danger = dangerIn(problems, item);
  const refused =
    refusedIn(problems, item)?.why ?? (isAdult(item) ? "adult" : null);
  checkLater(hostsOf(item));
  const reported =
    (user && (await reportedAmong(user.id, [item.id])).get(item.id)) ?? null;
  // Something's wrong with it, so it can't be shared.
  const warned = danger !== null || refused !== null || reported !== null;
  // Your own library still opens a link that can't be shared.
  const unsafe = danger !== null || reported === "dangerous";
  const summary = saved && (await getSummary(saved.userId, saved.id));
  // The same as on your save in Honey. Others get those they can open.
  const own = saved && (await listMentions(saved.userId, saved.id));
  const jars = saved ? await listProjects(saved.userId) : [];
  const jar = jars.find((j) => j.id === saved?.projectId);
  const ai = saved !== null && !warned && (await canUseAi(saved.userId));
  // A link shared from another instance, not described yet: try again now.
  if (!item.describedAt && !danger && !refused) describeLater(item.id);
  const hub = hubUrl();
  // On the hub, the hive is right here: show it to everyone.
  const finds = hub ? [] : await relatedTo([item.id]);
  const picks = contributions.filter((c) => c.contribution.kind === "pick");
  const others = contributions
    .filter((c) => c.contribution.kind !== "pick")
    .sort((a, b) => b.votes - a.votes);

  // Beside a button: the label and its pills flow together at the right edge,
  // with the first line level with the button.
  const besideButton =
    "sm:flex sm:justify-end sm:gap-x-2 sm:pt-2 sm:[&>dd]:contents sm:[&>dt]:shrink-0";
  // Beside the button that fills them in, for those who have it.
  const cells = (
    <PillRows className={ai ? `${besideButton} sm:flex-wrap` : "col-span-full"}>
      <PillRow label="Cells">
        {topics.map((t) => (
          <Link key={t.slug} href={`/c/${t.slug}`} className="pill">
            {t.name}
          </Link>
        ))}
      </PillRow>
    </PillRows>
  );

  return (
    <article>
      <header className="mb-8">
        {warned && (
          <div className="mb-6">
            {danger && <DangerNotice host={danger} />}
            {!danger && refused && <RefusedNotice why={refused} />}
            {!danger && !refused && reported && (
              <ReportedNotice itemId={item.id} reason={reported} />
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
        {type && <p className="muted mb-1">{type}</p>}
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="my-3 text-stone-700 dark:text-neutral-300">
          {item.describedAt || danger || refused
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
        <div className="my-5 grid items-start gap-x-4 gap-y-3 text-sm sm:grid-cols-[fit-content(45%)_1fr]">
          {ai ? (
            <DescribeButton itemId={item.id}>{cells}</DescribeButton>
          ) : (
            cells
          )}
          {!unsafe && (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="button-outline min-w-0 gap-1 sm:col-start-1"
            >
              <span className="truncate">
                Open {item.domain.replace(/^www\./, "")}
              </span>
              <span>↗</span>
            </a>
          )}
          {user && !saved && (
            <form action={saveItemAction.bind(null, item.id, null)}>
              <button type="submit" className="button">
                Save
              </button>
            </form>
          )}
          {!user && !warned && (
            <SignInLink className="button justify-self-start">Save</SignInLink>
          )}
          {saved && (
            <PillRows className={warned ? "col-span-full" : besideButton}>
              <PillRow label="In the honey jar">
                <Link
                  href={jar ? `/honey?jar=${jar.slug}` : "/honey"}
                  title={jar?.name}
                  className="pill min-w-0"
                >
                  <span className="truncate">{jar?.name ?? "General"}</span>
                </Link>
              </PillRow>
            </PillRows>
          )}
        </div>
        <PillRows>
          {own ? (
            own.length > 0 && (
              <PillRow
                label={
                  own.some((m) => !m.saved)
                    ? "Other mentions (+ add to your honey)"
                    : "Other mentions"
                }
              >
                <MentionPills mentions={own} projectId={saved.projectId} />
              </PillRow>
            )
          ) : (
            <PillRow label="Other mentions">
              {mentions.map((i) => (
                <Link key={i.id} href={`/items/${i.id}`} className="pill">
                  {i.title}
                </Link>
              ))}
            </PillRow>
          )}
        </PillRows>
        <PillRows>
          <PillRow label="Mentioned in">
            {mentionedIn.map((i) => (
              <Link key={i.id} href={`/items/${i.id}`} className="pill">
                {i.title}
              </Link>
            ))}
          </PillRow>
        </PillRows>
      </header>

      {saved && (
        <section className="card mb-6">
          <h2 className="font-medium">Your save</h2>
          <p className="muted mb-3">Only you can see this.</p>
          {(summary || ai) && (
            <div className="mb-4 border-b border-dashed border-rule pb-4 text-sm">
              <div className="flex items-center justify-between gap-4">
                <h3>Summary</h3>
                {ai && (
                  <SummariseButton
                    saveId={saved.id}
                    label={summary ? "Summarise again" : "Summarise"}
                  />
                )}
              </div>
              {summary && (
                <div className="mt-2 text-stone-700 dark:text-neutral-300">
                  <Markdown>{summary}</Markdown>
                </div>
              )}
            </div>
          )}
          <EditSave
            save={saved}
            projects={jars.filter((j) => !j.archivedAt || j.id === jar?.id)}
            tags={await listTags(saved.userId)}
          />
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
                signedIn={!!user}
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

      <div className="mt-12 flex flex-wrap items-start gap-x-4 gap-y-2 text-xs empty:hidden">
        {picks.length > 0 && (
          <span className="muted">Kept by {picks.length}</span>
        )}
        {user && !warned && <ReportButton itemId={item.id} />}
      </div>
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
