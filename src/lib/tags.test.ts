import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { db } from "@/db";
import { category, item, save, user } from "@/db/schema";
import { listTags } from "./saves";
import { parseTags, suggestTags } from "./utils";

test("only your own tags are suggested, the ones you use most first", async () => {
  await db.insert(user).values(
    ["ana", "ben"].map((id) => ({
      id,
      name: id,
      username: id,
      email: `${id}@example.com`,
    })),
  );
  const [other] = await db
    .select({ id: category.id })
    .from(category)
    .where(eq(category.slug, "other"));
  const items = await db
    .insert(item)
    .values(
      ["a", "b"].map((path) => ({
        url: `https://example.com/${path}`,
        domain: "example.com",
        type: "tool" as const,
        title: path,
        summary: "",
        tags: ["public"],
        categoryId: other.id,
      })),
    )
    .returning();
  await db.insert(save).values([
    { userId: "ana", itemId: items[0].id, tags: ["art", "video"] },
    { userId: "ana", itemId: items[1].id, tags: ["video", "zen"] },
    { userId: "ben", itemId: items[0].id, tags: ["secret"] },
  ]);

  expect(await listTags("ana")).toEqual(["video", "art", "zen"]);
});

test("suggestions match anywhere in a tag, starts first, without chosen ones", () => {
  const mine = ["sci-fi film", "video", "filmmaking", "film"];
  expect(suggestTags(mine, [], " Film")).toEqual([
    "filmmaking",
    "film",
    "sci-fi film",
  ]);
  expect(suggestTags(mine, ["film"], "film")).toEqual([
    "filmmaking",
    "sci-fi film",
  ]);
  expect(suggestTags(mine, ["video"], "")).toEqual([
    "sci-fi film",
    "filmmaking",
    "film",
  ]);
});

test("a typed or pasted list becomes separate tags, each once", () => {
  expect(parseTags("AI, Video editing , ai,,")).toEqual([
    "ai",
    "video editing",
  ]);
});
