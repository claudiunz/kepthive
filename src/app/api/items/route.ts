import type { NextRequest } from "next/server";
import { searchItems } from "@/lib/feeds";

/** Public search across shared items: /api/items?q=video */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim();
  if (!query) return Response.json({ error: "Add ?q=" }, { status: 400 });
  return Response.json(await searchItems(query));
}
