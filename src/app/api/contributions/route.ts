import { getUser } from "@/lib/auth";
import { approvedCategories } from "@/lib/categories";
import { contribute, parseContribution } from "@/lib/contributions";
import { itemFromRecord, itemSchema } from "@/lib/transfer";
import { UserError } from "@/lib/utils";

/**
 * Shares a pick, review, tip or guide publicly, from a self-hosted instance.
 * JSON body: `{ item: record, kind, rating?, body? }`. Returns `{ id }`.
 */
export async function POST(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { item, ...rest } = (await request.json().catch(() => null)) ?? {};
    const record = itemSchema.safeParse(item);
    if (!record.success) throw new UserError("Invalid item.");
    const input = parseContribution(rest);

    const found = await itemFromRecord(record.data, await approvedCategories());
    const id = await contribute(user.id, found.id, input);
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    if (error instanceof UserError)
      return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
