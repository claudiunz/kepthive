import { z } from "zod";
import { MAX_SEEDS, relatedToUrls } from "@/lib/related";

const bodySchema = z.object({
  urls: z.array(z.string().max(2000)).min(1).max(MAX_SEEDS),
});

/**
 * What people shared alongside these links, from public shares only.
 * JSON body: `{ urls: [...] }`. Returns `{ items }`. The links aren't stored.
 */
export async function POST(request: Request) {
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: "Send up to 50 urls." }, { status: 400 });
  }
  return Response.json({ items: await relatedToUrls(body.data.urls) });
}
