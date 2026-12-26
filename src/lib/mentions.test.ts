import { expect, test } from "vitest";
import { db } from "@/db";
import { contribution, mention, user } from "@/db/schema";
import { itemForLink } from "./describing";
import { getItem } from "./feeds";
import { listMentions, listSaves, saveItem } from "./saves";

test("you see what your own save mentions, and nobody else does", async () => {
  await db.insert(user).values(
    ["ana", "ben"].map((id) => ({
      id,
      name: id,
      username: id,
      email: `${id}@example.com`,
    })),
  );
  const post = await itemForLink("https://post.example");
  const tool = await itemForLink("https://tool.example");
  await db.insert(mention).values({ itemId: post.id, mentionedId: tool.id });
  await saveItem("ana", post.id);
  await db
    .insert(contribution)
    .values({ userId: "ana", itemId: post.id, kind: "pick" });

  const [{ save: mine, mentions }] = await listSaves("ana");
  expect(mentions).toMatchObject([{ title: "tool.example", saved: false }]);
  expect(await listMentions("ana", mine.id)).toEqual(mentions);

  // Ben can open the post, but not what it mentions, nor ask by Ana's save.
  expect((await getItem(post.id, "ben"))?.mentions).toEqual([]);
  expect((await getItem(post.id))?.mentions).toEqual([]);
  expect(await listMentions("ben", mine.id)).toEqual([]);
});
