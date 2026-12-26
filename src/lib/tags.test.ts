import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import { db } from "@/db";
import { category, item, save, user } from "@/db/schema";
import { getSave, listTags, updateSave } from "./saves";
import { parseTags, suggestTags } from "./utils";

beforeEach(async () => {
  await db.delete(item);
  await db.delete(user);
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
    {
      userId: "ana",
      itemId: items[0].id,
      tags: ["art", "video"],
      note: "Mine",
    },
    { userId: "ana", itemId: items[1].id, tags: ["video", "zen"] },
    { userId: "ben", itemId: items[0].id, tags: ["secret"] },
  ]);
});

test("only your own tags are suggested, the ones you use most first", async () => {
  expect(await listTags("ana")).toEqual(["video", "art", "zen"]);
});

test("you can only change your own save", async () => {
  const [{ itemId, id }] = await db
    .select()
    .from(save)
    .where(eq(save.note, "Mine"));
  const form = new FormData();
  form.set("status", "kept");
  form.set("tags", "Film, new");
  form.set("note", "Changed");

  await updateSave("ben", id, form);
  expect(await getSave("ana", itemId)).toMatchObject({
    tags: ["art", "video"],
    note: "Mine",
  });

  await updateSave("ana", id, form);
  expect(await getSave("ana", itemId)).toMatchObject({
    tags: ["film", "new"],
    note: "Changed",
    status: "kept",
  });
  expect(await getSave("ben", itemId)).toMatchObject({ tags: ["secret"] });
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
