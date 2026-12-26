import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { db } from "@/db";
import { item, user } from "@/db/schema";
import { itemForLink } from "./describing";
import { keptSection, listKept } from "./library";
import { saveItem } from "./saves";

test('a save says what type of thing it is, unless that\'s "other"', async () => {
  await db.insert(user).values({
    id: "ana",
    name: "Ana",
    username: "ana",
    email: "ana@example.com",
  });
  const { id } = await itemForLink("https://example.com/a");
  await saveItem("ana", id);
  const kept = async () => keptSection((await listKept("ana"))[0]);

  expect(await kept()).not.toContain("Type:");
  await db.update(item).set({ type: "tool" }).where(eq(item.id, id));
  expect(await kept()).toContain("- Type: tool");
});
