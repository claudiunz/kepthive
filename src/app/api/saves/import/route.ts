import { getUser } from "@/lib/auth";
import { importRecords } from "@/lib/transfer";
import { UserError } from "@/lib/utils";

const unauthorized = () =>
  Response.json({ error: "Unauthorized" }, { status: 401 });

/** Who the key belongs to. A self-hosted instance calls this to check a key. */
export async function GET(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return unauthorized();
  return Response.json({ username: user.username, name: user.name });
}

/**
 * Adds or updates saves synced from your own Kepthive instance, as they are: no page
 * is read and no AI runs. JSON body: `{ "saves": [record, …] }`, up to 100.
 */
export async function POST(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return unauthorized();

  try {
    const body = await request.json().catch(() => null);
    const results = await importRecords(user.id, body?.saves);
    return Response.json({ results });
  } catch (error) {
    if (error instanceof UserError)
      return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
