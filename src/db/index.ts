import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const connect = (connectionString: string, max?: number) =>
  drizzle(new Pool({ connectionString, max }), { schema });

type Db = ReturnType<typeof connect>;
type Env = { HYPERDRIVE?: { connectionString: string } };

// Node (Docker, `next dev`): one pool for the process. It connects lazily, so
// builds don't need a database.
let shared: Db | undefined;

// Cloudflare Workers can't reuse a connection across requests, so each request
// gets its own, through Hyperdrive, which keeps the real pool near the database.
// Its query cache must be off (see the README): the app reads what it just wrote.
const perRequest = new WeakMap<object, Db>();

function current(): Db {
  let context: ReturnType<typeof getCloudflareContext> | undefined;
  try {
    context = getCloudflareContext();
  } catch {
    // Not running on Workers.
  }
  const hyperdrive = (context?.env as Env | undefined)?.HYPERDRIVE;
  if (!context || !hyperdrive) {
    shared ??= connect(process.env.DATABASE_URL ?? "");
    return shared;
  }

  const request = context.ctx as object;
  let db = perRequest.get(request);
  if (!db) {
    // Workers allow 6 open connections per request.
    db = connect(hyperdrive.connectionString, 5);
    perRequest.set(request, db);
  }
  return db;
}

/** The database for the current runtime and request. */
export const db = new Proxy({} as Db, {
  get(_, key) {
    const target = current();
    const value = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) : value;
  },
});
