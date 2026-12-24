import { getUser } from "@/lib/auth";
import { batchOf, importEntries, listEntries } from "@/lib/transfer";
import { UserError } from "@/lib/utils";

const unauthorized = () =>
  Response.json({ error: "Unauthorized" }, { status: 401 });

/**
 * Your projects, saves, notes and drafts, for your own Kepthive instance to
 * copy. `?since=` leaves out what hasn't changed since the `asOf` of an earlier
 * answer.
 */
export async function GET(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return unauthorized();

  const asOf = new Date().toISOString();
  const since = Date.parse(
    new URL(request.url).searchParams.get("since") ?? "1970-01-01",
  );
  if (Number.isNaN(since))
    return Response.json({ error: "since isn't a date." }, { status: 400 });

  const entries = (await listEntries(user.id))
    .filter((e) => e.changedAt >= since)
    .map((e) => e.entry);
  return Response.json({ asOf, entries });
}

/**
 * Adds or updates entries sent from your own instance, as they are, and
 * privately. The newer version wins. JSON body: `{ "entries": [entry, …] }`, up
 * to 100.
 */
export async function POST(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return unauthorized();

  try {
    const body = await request.json().catch(() => null);
    const results = await importEntries(user.id, batchOf(body?.entries));
    return Response.json({ results });
  } catch (error) {
    if (error instanceof UserError)
      return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
