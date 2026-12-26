import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { db } from "@/db";
import { category, extraction, item, save, user } from "@/db/schema";
import { getSummary } from "./saves";

test("you get the latest summary of your own save, and nobody else's", async () => {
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
  const [{ id: itemId }] = await db
    .insert(item)
    .values({
      url: "https://example.com/a",
      domain: "example.com",
      type: "tool",
      title: "A",
      summary: "",
      categoryId: other.id,
    })
    .returning();
  const [{ id: saveId }] = await db
    .insert(save)
    .values({ userId: "ana", itemId })
    .returning();
  expect(await getSummary("ana", saveId)).toBeNull();

  const summary = { saveId, kind: "summary" as const, extractor: "test" };
  await db.insert(extraction).values([
    { ...summary, content: "New", createdAt: new Date("2026-02-01") },
    { ...summary, content: "Old", createdAt: new Date("2026-01-01") },
  ]);

  expect(await getSummary("ana", saveId)).toBe("New");
  expect(await getSummary("ben", saveId)).toBeNull();
});
