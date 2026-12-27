import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getUser } from "@/lib/auth";
import { listNotifications } from "@/lib/notifications";
import { markReadAction } from "../actions";

export const metadata: Metadata = { title: "Notifications" };

type Row = Awaited<ReturnType<typeof listNotifications>>[number];

function Message({ notification: n, actor, item, category }: Row) {
  const who = actor && (
    <>
      <Link href={`/hive/${actor.username}`}>{actor.name}</Link> @
      {actor.username}
    </>
  );
  switch (n.type) {
    case "new_contribution":
      return (
        <>
          {who} shared <Link href={`/items/${item?.id}`}>{item?.title}</Link>
        </>
      );
    case "new_follower":
      return <>{who} followed you</>;
    case "category_approved":
      return (
        <>
          Your cell <Link href={`/c/${category?.slug}`}>{category?.name}</Link>{" "}
          was approved
        </>
      );
    case "category_rejected":
      return <>Your cell {category?.name} wasn't approved</>;
  }
}

async function Notifications() {
  const user = await getUser();
  if (!user) redirect("/sign-in");
  const rows = await listNotifications(user.id);
  if (rows.length === 0) return <p className="muted">No notifications yet.</p>;

  return (
    <>
      <form action={markReadAction} className="mb-4">
        <button type="submit" className="muted underline">
          Mark all as read
        </button>
      </form>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li
            key={row.notification.id}
            className={`card text-sm ${row.notification.readAt ? "opacity-60" : ""}`}
          >
            <Message {...row} />
          </li>
        ))}
      </ul>
    </>
  );
}

export default function NotificationsPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Notifications</h1>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Notifications />
      </Suspense>
    </>
  );
}
