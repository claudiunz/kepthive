import { and, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  category,
  extraction,
  item,
  mention,
  project,
  SAVE_STATUSES,
  save,
} from "@/db/schema";
import {
  type ExtractedThing,
  type ExtractInput,
  extract,
  extractorName,
  summarise,
} from "./ai";
import { approvedCategories, resolveCategory } from "./categories";
import { instructionsFor } from "./instructions";
import { type Page, readPage } from "./pages";
import { projectIdFor } from "./projects";
import { canonicalUrl, doiOf, domainOf } from "./urls";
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
  page?: Page | null,
) {
  const [created] = await db
    .insert(item)
    .values({
      url,
      domain: domainOf(url),
      type: thing.type,
      title: thing.title.slice(0, 200),
      summary: thing.summary.slice(0, 500),
      imageUrl: page?.imageUrl,
      authors: (thing.authors.length
        ? thing.authors
        : (page?.authors ?? [])
      ).slice(0, 50),
      published: /^\d{4}(-\d{2}){0,2}$/.test(thing.published ?? "")
        ? thing.published
        : null,
      publisher: thing.publisher?.slice(0, 200),
      doi: doiOf(thing.doi ?? "") ?? doiOf(page?.doi ?? "") ?? doiOf(url),
      categoryId: resolveCategory(thing.category, cats),
      tags: parseTags(thing.tags.join(",")).slice(0, 5),
    })
    .onConflictDoNothing({ target: item.url })
    .returning();
  return created ?? (await findItem(url));
}

/**
 * Adds an item to your library, in a project or the general library. If it's
 * already saved, it moves to the given project. Returns the save only if new.
 */
async function addSave(
  userId: string,
  itemId: string,
  projectId: string | null,
) {
  const [created] = await db
    .insert(save)
    .values({ userId, itemId, projectId })
    .onConflictDoNothing()
    .returning();
  if (!created && projectId) {
    await db
      .update(save)
      .set({ projectId })
      .where(and(eq(save.userId, userId), eq(save.itemId, itemId)));
  }
  return created;
}

/**
 * Saves a link, text or screenshot to the user's library. The AI describes it
 * and finds the things it mentions; a link that's already known needs no AI.
 */
export async function createSave(
  userId: string,
  input: ExtractInput,
  projectId: string | null = null,
) {
  if (!input.url && !input.text && !input.image) {
    throw new UserError("Add a link, some text or a screenshot.");
  }

  const url = input.url ? canonicalUrl(input.url) : null;
  if (input.url && !url) throw new UserError("That link doesn't look right.");

  if (url) {
    const known = await findItem(url);
    if (known) {
      await addSave(userId, known.id, projectId);
      return known;
    }
  }

  // Read the page itself (as typed: some sites only answer on "www.").
  const page = input.url ? await readPage(input.url) : null;
  const cats = await approvedCategories();
  const { output, extractor } = await extract(
    { ...input, page },
    cats.map((c) => c.slug),
    await instructionsFor(userId, projectId),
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
    ? await upsertItem(ownUrl, output.item, cats, ownUrl === url ? page : null)
    : mentioned.shift();
  if (!main) throw new UserError("Couldn't find a link for that. Add one.");

  if (mentioned.length) {
    await db
      .insert(mention)
      .values(mentioned.map((m) => ({ itemId: main.id, mentionedId: m.id })))
      .onConflictDoNothing();
  }

  const created = await addSave(userId, main.id, projectId);
  if (created) {
    await db.insert(extraction).values([
      {
        saveId: created.id,
        kind: "metadata",
        content: JSON.stringify(output),
        extractor,
      },
      {
        saveId: created.id,
        kind: "summary",
        content: output.privateSummary.slice(0, 2000),
        extractor,
      },
    ]);
  }
  return main;
}

/**
 * Writes (or rewrites) your private summary of a save, following your
 * instructions. Used for links that were already known, and older saves.
 */
export async function summariseSave(userId: string, saveId: string) {
  const [found] = await db
    .select({ save, item })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id))
    .where(and(eq(save.id, saveId), eq(save.userId, userId)));
  if (!found) throw new UserError("Save not found.");

  const page = await readPage(found.item.url);
  const content = await summarise(
    {
      url: found.item.url,
      text: [found.item.title, found.item.summary, found.save.note]
        .filter(Boolean)
        .join("\n"),
      page,
    },
    await instructionsFor(userId, found.save.projectId),
  );
  if (!content) throw new UserError("Couldn't summarise that. Try again.");
  await db
    .insert(extraction)
    .values({ saveId, kind: "summary", content, extractor: extractorName() });
}

/** Saves a known item, e.g. a tool mentioned in a post you saved. */
export async function saveItem(
  userId: string,
  itemId: string,
  projectId: string | null = null,
) {
  await addSave(userId, itemId, projectId);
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
      // Empty moves it to the general library.
      ...(form.has("project") && {
        projectId: await projectIdFor(userId, form.get("project")),
      }),
    })
    .where(and(eq(save.id, id), eq(save.userId, userId)));
}

export async function deleteSave(userId: string, id: string) {
  await db.delete(save).where(and(eq(save.id, id), eq(save.userId, userId)));
}

/**
 * Your library: everything, the general library (projectId null), or one
 * project's saves.
 */
export async function listSaves(userId: string, projectId?: string | null) {
  let inProject: SQL | undefined;
  if (projectId === null) inProject = isNull(save.projectId);
  else if (projectId) inProject = eq(save.projectId, projectId);

  const saves = await db
    .select({
      save,
      item,
      category: { slug: category.slug, name: category.name },
      project: { name: project.name, slug: project.slug },
    })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id))
    .innerJoin(category, eq(item.categoryId, category.id))
    .leftJoin(project, eq(save.projectId, project.id))
    .where(and(eq(save.userId, userId), inProject))
    .orderBy(desc(save.createdAt));

  const ids = saves.map((s) => s.item.id);
  const mentions = ids.length
    ? await db
        .select({ itemId: mention.itemId, item })
        .from(mention)
        .innerJoin(item, eq(mention.mentionedId, item.id))
        .where(inArray(mention.itemId, ids))
    : [];
  // Mentions saved anywhere in your library, not just in this view.
  const mentionedIds = mentions.map((m) => m.item.id);
  const saved = mentionedIds.length
    ? await db
        .select({ itemId: save.itemId })
        .from(save)
        .where(and(eq(save.userId, userId), inArray(save.itemId, mentionedIds)))
    : [];
  const savedIds = new Set(saved.map((s) => s.itemId));

  const saveIds = saves.map((s) => s.save.id);
  const summaries = saveIds.length
    ? await db
        .select({ saveId: extraction.saveId, content: extraction.content })
        .from(extraction)
        .where(
          and(
            inArray(extraction.saveId, saveIds),
            eq(extraction.kind, "summary"),
          ),
        )
        .orderBy(desc(extraction.createdAt))
    : [];

  return saves.map((s) => ({
    ...s,
    // Newest first, so the first match is the latest summary.
    summary: summaries.find((x) => x.saveId === s.save.id)?.content ?? null,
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
