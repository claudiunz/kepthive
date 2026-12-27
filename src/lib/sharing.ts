import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { contribution, item } from "@/db/schema";
import {
  contribute,
  deleteContribution,
  parseContribution,
} from "./contributions";
import { isConfirmed } from "./email-confirmation";
import { hubUrl } from "./hub";
import { checkShareable, reportedAmong } from "./reports";
import { getSyncTarget, isHub, publishToHub, unpublishFromHub } from "./sync";
import { UserError } from "./utils";

// Public sharing lives on the hub. On the hub, a share is stored there. On a
// self-hosted instance, it's published to your account on the hub first, then
// kept here too, with its hub id, so you can see and delete it.

export async function share(userId: string, itemId: string, input: unknown) {
  const parsed = parseContribution(input);
  if (isHub()) return contribute(userId, itemId, parsed);

  const [found] = await db.select().from(item).where(eq(item.id, itemId));
  if (!found) throw new UserError("Item not found.");
  await checkShareable(userId, found);
  const hubId = await publishToHub(userId, found.url, parsed);
  return contribute(userId, itemId, parsed, hubId);
}

/** What to ask about sharing. hub: its host, when sharing publishes it there. */
export type ShareOffer = { itemId: string; hub: string | null };

/**
 * Whether to ask someone to share what they just saved. Not if they can't, as
 * they didn't confirm their email, reported it or aren't connected to the hub, or
 * if they shared it before.
 */
export async function offerToShare(
  userId: string,
  itemId: string,
): Promise<ShareOffer | undefined> {
  const hub = hubUrl();
  if (hub && !(await getSyncTarget(userId))) return;
  if (!(await isConfirmed(userId))) return;
  if ((await reportedAmong(userId, [itemId])).size) return;
  const [shared] = await db
    .select({ id: contribution.id })
    .from(contribution)
    .where(
      and(eq(contribution.userId, userId), eq(contribution.itemId, itemId)),
    )
    .limit(1);
  if (shared) return;
  return { itemId, hub: hub && new URL(hub).host };
}

export async function unshare(userId: string, id: string) {
  const [found] = await db
    .select({ hubId: contribution.hubId })
    .from(contribution)
    .where(and(eq(contribution.id, id), eq(contribution.userId, userId)));
  if (found?.hubId && !isHub()) await unpublishFromHub(userId, found.hubId);
  await deleteContribution(userId, id);
}
