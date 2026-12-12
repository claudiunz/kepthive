import type { NextRequest } from "next/server";
import { searchTools } from "@/lib/tools";

/** Public search across reviewed tools: /api/tools?q=video */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q") ?? undefined;
  return Response.json(await searchTools(query));
}
