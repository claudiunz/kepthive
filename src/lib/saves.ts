import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  category,
  extraction,
  item,
  mention,
  SAVE_STATUSES,
  save,
} from "@/db/schema";
import { type ExtractedThing, type ExtractInput, extract } from "./ai";
import { approvedCategories, resolveCategory } from "./categories";
import { canonicalUrl, domainOf } from "./urls";
import { fields, parseTags, UserError } from "./utils";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const saveFormSchema = z.object({
  url: z.string().max(2000).optional(),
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

async function findItem(url: string) {
  const [found] = await db.select().from(item).where(eq(item.url, url));
  return found;
}

type Categories = Awaited<ReturnType<typeof approvedCategories>>;

/** Finds the item for a URL, or creates it from what the AI found. */
async function upsertItem(
  url: string,
  thing: ExtractedThing,
  cats: Categories,
) {
  const [created] = await db
    .insert(item)
    .values({
      url,
      domain: domainOf(url),
      type: thing.type,
      title: thing.title.slice(0, 200),
      summary: thing.summary.slice(0, 500),
      author: thing.author,
      categoryId: resolveCategory(thing.category, cats),
      tags: parseTags(thing.tags.join(",")).slice(0, 5),
    })
    .onConflictDoNothing({ target: item.url })
    .returning();
  return created ?? (await findItem(url));
}

async function addSave(userId: string, itemId: string, sourceUrl?: string) {
  const [created] = await db
    .insert(save)
    .values({ userId, itemId, sourceUrl })
    .onConflictDoNothing()
    .returning();
  return created;
}

/**
 * Saves a link, text or screenshot to the user's library. The AI describes it
 * and finds the things it mentions; a link that's already known needs no AI.
 */
export async function createSave(userId: string, input: ExtractInput) {
  if (!input.url && !input.text && !input.image) {
    throw new UserError("Add a link, some text or a screenshot.");
  }

  const url = input.url ? canonicalUrl(input.url) : null;
  if (input.url && !url) throw new UserError("That link doesn't look right.");

  if (url) {
    const known = await findItem(url);
    if (known) {
      await addSave(userId, known.id);
      return known;
    }
  }

  const cats = await approvedCategories();
  const { output, extractor } = await extract(
    input,
    cats.map((c) => c.slug),
  );

  const mentioned = [];
  for (const thing of output.mentions.slice(0, 3)) {
    const mentionUrl = thing.url && canonicalUrl(thing.url);
    if (mentionUrl && mentionUrl !== url) {
      mentioned.push(await upsertItem(mentionUrl, thing, cats));
    }
  }

  // Without a link, the saved thing is the content's own URL, or what it's about.
  const ownUrl = url ?? (output.item.url && canonicalUrl(output.item.url));
  const main = ownUrl
    ? await upsertItem(ownUrl, output.item, cats)
    : mentioned.shift();
  if (!main) throw new UserError("Couldn't find a link for that. Add one.");

  if (mentioned.length) {
    await db
      .insert(mention)
      .values(mentioned.map((m) => ({ itemId: main.id, mentionedId: m.id })))
      .onConflictDoNothing();
  }

  const created = await addSave(userId, main.id);
  if (created) {
    await db.insert(extraction).values({
      saveId: created.id,
      kind: "metadata",
      content: JSON.stringify(output),
      extractor,
    });
  }
  return main;
}

/** Saves a known item, e.g. a tool mentioned in a post you saved. */
export async function saveItem(userId: string, itemId: string) {
  await addSave(userId, itemId);
}

const updateSchema = z.object({
  status: z.enum(SAVE_STATUSES),
  note: z.string().max(5000).optional(),
  tags: z.string().max(500).optional(),
});

export async function updateSave(userId: string, id: string, form: FormData) {
  const parsed = updateSchema.safeParse(fields(form));
  if (!parsed.success) throw new UserError("Invalid update.");

  await db
    .update(save)
    .set({
      status: parsed.data.status,
      note: parsed.data.note ?? null,
      tags: parseTags(parsed.data.tags),
    })
    .where(and(eq(save.id, id), eq(save.userId, userId)));
}

export async function deleteSave(userId: string, id: string) {
  await db.delete(save).where(and(eq(save.id, id), eq(save.userId, userId)));
}

export async function listSaves(userId: string) {
  const saves = await db
    .select({
      save,
      item,
      category: { slug: category.slug, name: category.name },
    })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id))
    .innerJoin(category, eq(item.categoryId, category.id))
    .where(eq(save.userId, userId))
    .orderBy(desc(save.createdAt));

  const ids = saves.map((s) => s.item.id);
  const mentions = ids.length
    ? await db
        .select({ itemId: mention.itemId, item })
        .from(mention)
        .innerJoin(item, eq(mention.mentionedId, item.id))
        .where(inArray(mention.itemId, ids))
    : [];
  const savedIds = new Set(ids);

  return saves.map((s) => ({
    ...s,
    mentions: mentions
      .filter((m) => m.itemId === s.item.id)
      .map((m) => ({ ...m.item, saved: savedIds.has(m.item.id) })),
  }));
}

export async function getSave(userId: string, itemId: string) {
  const [found] = await db
    .select()
    .from(save)
    .where(and(eq(save.userId, userId), eq(save.itemId, itemId)));
  return found ?? null;
}
