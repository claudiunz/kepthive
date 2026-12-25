import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { contribution, item } from "@/db/schema";
import {
  contribute,
  deleteContribution,
  parseContribution,
} from "./contributions";
import { hostsOf, refuseDangerous } from "./sites";
import { isHub, publishToHub, unpublishFromHub } from "./sync";
import { UserError } from "./utils";

// Public sharing lives on the hub. On the hub, a share is stored there. On a
// self-hosted instance, it's published to your account on the hub first, then
// kept here too, with its hub id, so you can see and delete it.

export async function share(userId: string, itemId: string, input: unknown) {
  const parsed = parseContribution(input);
  if (isHub()) return contribute(userId, itemId, parsed);

  const [found] = await db.select().from(item).where(eq(item.id, itemId));
  if (!found) throw new UserError("Item not found.");
  await refuseDangerous(...hostsOf(found));
  const hubId = await publishToHub(userId, found.url, parsed);
  return contribute(userId, itemId, parsed, hubId);
}

export async function unshare(userId: string, id: string) {
  const [found] = await db
    .select({ hubId: contribution.hubId })
    .from(contribution)
    .where(and(eq(contribution.id, id), eq(contribution.userId, userId)));
  if (found?.hubId && !isHub()) await unpublishFromHub(userId, found.hubId);
  await deleteContribution(userId, id);
}
