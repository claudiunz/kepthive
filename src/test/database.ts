import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { vi } from "vitest";
import * as schema from "@/db/schema";

// Every test file gets its own empty Postgres, in memory. DATABASE_URL is never
// used, so tests can't touch your library.
vi.mock("@/db", async () => {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return { db };
});
