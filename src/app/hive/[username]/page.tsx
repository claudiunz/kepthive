import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Feed } from "@/components/feed";
import { FollowButton } from "@/components/follow-button";
import { getUser } from "@/lib/auth";
import { hiveFeed } from "@/lib/feeds";
import { getHive } from "@/lib/follows";

type Props = PageProps<"/hive/[username]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const hive = await getHive((await params).username);
  return hive ? { title: `${hive.name}'s hive` } : {};
}

async function Hive({ params }: Pick<Props, "params">) {
  const hive = await getHive((await params).username);
  if (!hive) notFound();
  const [user, feed] = await Promise.all([getUser(), hiveFeed(hive.id)]);

  return (
    <>
      <header className="mb-8 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{hive.name}</h1>
          <p className="muted">@{hive.username}</p>
        </div>
        <FollowButton type="user" id={hive.id} viewerId={user?.id} />
      </header>
      <Feed entries={feed} empty="Nothing shared yet." />
    </>
  );
}

export default function HivePage({ params }: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <Hive params={params} />
    </Suspense>
  );
}
