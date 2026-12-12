import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { STATUSES, save, tool } from "@/db/schema";
import { type ExtractInput, extractTool } from "./ai";

/** An error whose message is safe to show to the user. */
export class UserError extends Error {}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const SOCIAL_DOMAINS = [
  "facebook.com",
  "fb.watch",
  "instagram.com",
  "threads.net",
  "tiktok.com",
  "youtube.com",
  "youtu.be",
  "x.com",
  "twitter.com",
  "linkedin.com",
  "reddit.com",
];

/** "https://www.Cursor.com/pricing" -> "cursor.com" */
export function toDomain(url: string): string | null {
  try {
    const { hostname } = new URL(url.includes("://") ? url : `https://${url}`);
    return hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

function isSocial(domain: string) {
  return SOCIAL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}

/** Empty form fields become undefined, so optional validation works. */
function fields(form: FormData) {
  return Object.fromEntries(
    [...form.entries()].map(([k, v]) => [k, v === "" ? undefined : v]),
  );
}

const saveFormSchema = z.object({
  url: z.url().max(2000).optional(),
  text: z.string().max(5000).optional(),
});

export async function parseSaveForm(form: FormData): Promise<ExtractInput> {
  const parsed = saveFormSchema.safeParse(fields(form));
  if (!parsed.success) throw new UserError("Check the link and text.");

  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return parsed.data;
  if (!file.type.startsWith("image/")) throw new UserError("Upload an image.");
  if (file.size > MAX_IMAGE_BYTES) throw new UserError("Image is over 5 MB.");

  return {
    ...parsed.data,
    image: {
      data: new Uint8Array(await file.arrayBuffer()),
      mediaType: file.type,
    },
  };
}

async function findTool(domain: string) {
  const [found] = await db.select().from(tool).where(eq(tool.domain, domain));
  return found;
}

async function findOrCreateTool(input: ExtractInput) {
  // A direct link to a known tool needs no AI call.
  const linked = input.url && toDomain(input.url);
  if (linked && !isSocial(linked)) {
    const known = await findTool(linked);
    if (known) return known;
  }

  const extracted = await extractTool(input);
  if (!extracted) throw new UserError("Couldn't find a tool in that post.");

  const domain = toDomain(extracted.website);
  if (!domain || isSocial(domain)) {
    throw new UserError(`Couldn't find a website for ${extracted.name}.`);
  }

  const [created] = await db
    .insert(tool)
    .values({
      name: extracted.name,
      domain,
      url: `https://${domain}`,
      summary: extracted.summary,
      category: extracted.category,
      pricing: extracted.pricing,
    })
    .onConflictDoNothing({ target: tool.domain })
    .returning();

  return created ?? (await findTool(domain));
}

/** Saves the tool found in a link, text or screenshot to the user's library. */
export async function createSave(userId: string, input: ExtractInput) {
  if (!input.url && !input.text && !input.image) {
    throw new UserError("Add a link, some text or a screenshot.");
  }

  const found = await findOrCreateTool(input);
  await db
    .insert(save)
    .values({ userId, toolId: found.id, sourceUrl: input.url })
    .onConflictDoNothing();

  return found;
}

const updateSchema = z.object({
  status: z.enum(STATUSES),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  note: z.string().max(2000).optional(),
});

export async function updateSave(userId: string, id: string, form: FormData) {
  const parsed = updateSchema.safeParse(fields(form));
  if (!parsed.success) throw new UserError("Invalid review.");

  await db
    .update(save)
    .set({
      status: parsed.data.status,
      rating: parsed.data.rating ?? null,
      note: parsed.data.note ?? null,
      isPublic: form.get("isPublic") === "on",
    })
    .where(and(eq(save.id, id), eq(save.userId, userId)));
}

export async function deleteSave(userId: string, id: string) {
  await db.delete(save).where(and(eq(save.id, id), eq(save.userId, userId)));
}

export async function listSaves(userId: string) {
  return db
    .select({ save, tool })
    .from(save)
    .innerJoin(tool, eq(save.toolId, tool.id))
    .where(eq(save.userId, userId))
    .orderBy(desc(save.createdAt));
}
