import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Feed } from "@/components/feed";
import { FollowButton } from "@/components/follow-button";
import { getUser } from "@/lib/auth";
import { personFeed } from "@/lib/feeds";
import { getPerson } from "@/lib/follows";

type Props = PageProps<"/hive/[username]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const person = await getPerson((await params).username);
  return person ? { title: `${person.name} (@${person.username})` } : {};
}

async function Person({ params }: Pick<Props, "params">) {
  const person = await getPerson((await params).username);
  if (!person) notFound();
  const [user, feed] = await Promise.all([getUser(), personFeed(person.id)]);

  return (
    <>
      <header className="mb-8 flex items-center justify-between gap-4">
        <div>
          <p className="label text-stamp">Bee</p>
          <h1 className="mt-2 text-2xl font-semibold">{person.name}</h1>
          <p className="muted">@{person.username}</p>
        </div>
        <FollowButton type="user" id={person.id} viewerId={user?.id} />
      </header>
      <Feed entries={feed} empty="Nothing shared yet." />
    </>
  );
}

export default function PersonPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <Person params={params} />
    </Suspense>
  );
}
