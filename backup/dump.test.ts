import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { expect, test } from "vitest";
import { category, item, note, save, user } from "@/db/schema";
import { dump } from "./dump";

async function newDatabase() {
  const client = new PGlite();
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: "./drizzle" });
  return { client, db };
}

async function backUp(client: PGlite) {
  let sql = "";
  for await (const part of dump(client)) sql += part;
  return sql;
}

// It sets up two databases, which takes CI close to the usual 5 seconds.
test("restores everything, exactly as it was", {
  timeout: 30_000,
}, async () => {
  const { client, db } = await newDatabase();
  await db.insert(user).values({ id: "ada", name: "Ada", email: "a@b.nz" });
  const [{ id: categoryId }] = await db.select().from(category).limit(1);
  const [{ id: itemId }] = await db
    .insert(item)
    .values({
      url: "https://example.com/tool",
      domain: "example.com",
      type: "tool",
      title: "A tool",
      summary: "What it does",
      categoryId,
    })
    .returning();
  await db.insert(save).values({
    userId: "ada",
    itemId,
    tags: ["two words", 'quo"te', "a,b", "NULL"],
  });
  // More than one batch, with text that would break careless quoting.
  const text = "It's $$ a \\ note; :name \n-- 蜂 🐝 'drop table save;";
  await db.insert(note).values(
    Array.from({ length: 501 }, (_, n) => ({
      userId: "ada",
      title: `Note ${n}`,
      body: text,
    })),
  );
  const sql = await backUp(client);

  const restored = await newDatabase();
  // Not in the backup, so restoring removes it.
  await restored.db
    .insert(user)
    .values({ id: "bob", name: "Bob", email: "b@b.nz" });
  await restored.client.exec(sql);

  expect(await restored.db.select().from(user)).toEqual(
    await db.select().from(user),
  );
  expect(await restored.db.select().from(save)).toEqual(
    await db.select().from(save),
  );
  expect(await restored.db.select().from(note)).toHaveLength(501);
  expect(await backUp(restored.client)).toBe(sql);
});

test("changes nothing when the file is cut short", async () => {
  const { client, db } = await newDatabase();
  const sql = await backUp(client);
  await db.insert(user).values({ id: "ada", name: "Ada", email: "a@b.nz" });

  await client.exec(sql.slice(0, sql.lastIndexOf("commit;")));
  await client.exec("rollback");

  expect(await db.select().from(user)).toHaveLength(1);
});

test("refuses to back up a database without tables", async () => {
  await expect(backUp(new PGlite())).rejects.toThrow("no tables");
});

// A dump doesn't include where a sequence has got to, so rows added after a
// restore would reuse old numbers. Ids here are UUIDs; keep it that way, or
// teach the dump about sequences.
test("the schema has no sequences", async () => {
  const { client } = await newDatabase();
  const { rows } = await client.query(
    "select relname from pg_class where relkind = 'S' and relnamespace = 'public'::regnamespace",
  );
  expect(rows).toEqual([]);
});
