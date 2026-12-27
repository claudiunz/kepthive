import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  notExists,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "@/db";
import {
  category,
  extraction,
  type ItemType,
  item,
  itemTopic,
  project,
  SAVE_STATUSES,
  save,
} from "@/db/schema";
import {
  aiEnabled,
  canUseAi,
  type ExtractedThing,
  type ExtractInput,
  extract,
  extractorName,
  summarise,
} from "./ai";
import { AiRefused, requireAi } from "./ai-balance";
import {
  approvedCategories,
  resolveTopics,
  setItemTopics,
  topicsOf,
} from "./categories";
import { describeFromPage, firstLink } from "./describe";
import {
  describeLater,
  itemDetails,
  itemForLink,
  readItem,
} from "./describing";
import { isHub } from "./hub";
import { instructionsFor } from "./instructions";
import { use } from "./limits";
import {
  addMentions,
  addOwnMentions,
  mentionsOf,
  safeMentions,
} from "./mentions";
import { type Page, readPage } from "./pages";
import { MAX_IMAGE_BYTES, TOO_LARGE } from "./pictures";
import { projectIdFor } from "./projects";
import { reportedAmong } from "./reports";
import {
  dangerIn,
  hostsOf,
  isAdult,
  notRefused,
  problemsAmong,
  refusedIn,
  refuseItem,
  refuseSites,
  refuseUnkeepable,
} from "./sites";
import {
  isAbout,
  LinkNeeded,
  nameOf,
  openRead,
  type Read,
  sealRead,
  suggestSite,
} from "./unlinked";
import { addressOf, canonicalUrl, domainOf, homeOf, speaksFor } from "./urls";
import { fields, parseTags, UserError } from "./utils";

// Things that are a page of their own, never the site they're on.
const CONTENT_TYPES = new Set<ItemType>([
  "article",
  "paper",
  "book",
  "video",
  "post",
  "recipe",
  "course",
  "repo",
  "skill",
]);

// The extractor of saves built from the page alone, without AI.
const FROM_PAGE = "kepthive/page";

const saveFormSchema = z.object({
  // From a form that asked for a link (see unlinked.ts).
  read: z.string().max(50_000).optional(),
  suggested: z.string().max(2000).optional(),
  url: z.string().max(2000).optional(),
  text: z.string().max(5000).optional(),
  tags: z.string().max(500).optional(),
});

/** What you save, plus the tags you chose, if any. */
export type SaveInput = ExtractInput & {
  tags?: string[];
  // What the AI read last time, when it needed a link.
  read?: string;
};

export async function parseSaveForm(form: FormData): Promise<SaveInput> {
  const parsed = saveFormSchema.safeParse(fields(form));
  if (!parsed.success) throw new UserError("Check the link and text.");
  const { tags, suggested, ...rest } = parsed.data;
  const data = {
    ...rest,
    url: suggested ?? rest.url,
    tags: parseTags(tags),
  };

  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return data;
  if (!file.type.startsWith("image/")) throw new UserError("Upload an image.");
  if (file.size > MAX_IMAGE_BYTES) throw new UserError(TOO_LARGE);

  return {
    ...data,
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

/**
 * The item for a link, also when you saved it before under another address. Only
 * you: where someone else's link led is what they say, and could be anywhere.
 */
async function findByLink(userId: string, url: string) {
  const found = await findItem(url);
  if (found) return found;
  const [viaSave] = await db
    .select({ item })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id))
    .where(and(eq(save.userId, userId), eq(save.sourceUrl, url)))
    .limit(1);
  return viaSave?.item;
}

/** The items for several links, by link, as findByLink finds one. */
export async function findByLinks(userId: string, urls: string[]) {
  const found = new Map<string, typeof item.$inferSelect>();
  if (!urls.length) return found;
  const viaSaves = await db
    .select({ url: save.sourceUrl, item })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id))
    .where(and(eq(save.userId, userId), inArray(save.sourceUrl, urls)));
  for (const { url, item } of viaSaves) if (url) found.set(url, item);
  const items = await db.select().from(item).where(inArray(item.url, urls));
  for (const known of items) found.set(known.url, known);
  return found;
}

type Categories = Awaited<ReturnType<typeof approvedCategories>>;

/** Finds the item for a link, or adds a placeholder with nothing but the link. */
async function placeholder(url: string) {
  await itemForLink(url);
  return findItem(url);
}

/** Finds the item for a URL, or creates it from what the AI found. */
async function upsertItem(
  url: string,
  thing: ExtractedThing,
  cats: Categories,
  page?: Page | null,
) {
  const topics = resolveTopics(thing.topics, cats);
  const [created] = await db
    .insert(item)
    .values({
      url,
      domain: domainOf(url),
      ...itemDetails(url, thing, page),
      categoryId: topics[0],
    })
    .onConflictDoNothing({ target: item.url })
    .returning();
  if (created) await setItemTopics(created.id, topics);
  return created ?? (await findItem(url));
}

/**
 * The item for something a page mentions. On the hub it's a placeholder: a page
 * doesn't decide what everyone reads about another one.
 */
const mentionedItem = (url: string, thing: ExtractedThing, cats: Categories) =>
  isHub() ? placeholder(url) : upsertItem(url, thing, cats);

/**
 * Adds an item to your library, in a project or the general library. If it's
 * already saved, it moves to the given project. Returns the save only if new.
 * Every save of one link goes through here, so nothing refused gets in.
 */
async function addSave(
  userId: string,
  itemId: string,
  projectId: string | null,
  extra: {
    title?: string | null;
    note?: string;
    tags?: string[];
    sourceUrl?: string | null;
  } = {},
) {
  await refuseUnkeepable(itemId);
  const [created] = await db
    .insert(save)
    .values({
      userId,
      itemId,
      projectId,
      title: extra.title,
      note: extra.note?.trim() || null,
      tags: extra.tags ?? [],
      sourceUrl: extra.sourceUrl,
    })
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

/** The link in what you save. Without AI, one in a caption counts too. */
export const linkIn = (input: SaveInput, ai: boolean) =>
  input.url || (ai ? undefined : firstLink(input.text));

/**
 * Saves a link, text or screenshot to the user's library. The page behind the
 * link is read, and the AI (if there is one) describes it and finds the things
 * it mentions. If the AI doesn't run for them, or fails, the save is built from
 * the page. A link that's already known needs neither. Throws DangerousSite,
 * and saves nothing, for a link that's dangerous to open (see saveOrDraft in
 * drafts.ts), and AdultSite or BannedSite for one that can't be kept.
 */
export async function createSave(
  userId: string,
  input: SaveInput,
  projectId: string | null = null,
) {
  // A new picture is something else to read.
  const read = input.image ? null : await openRead(userId, input.read);
  if (!input.url && read) {
    throw new LinkNeeded(nameOf(read.output.item.title), input.read as string);
  }
  if (!input.url && !input.text && !input.image) {
    throw new UserError("Add a link, some text or a screenshot.");
  }
  const ai = await canUseAi(userId);
  const link = linkIn(input, ai);
  const url = link ? canonicalUrl(link) : null;
  if (link && !url) throw new UserError("That link doesn't look right.");
  // Your caption or notes, and tags, stay on your save.
  const mine = { note: input.text?.slice(0, 2000), tags: input.tags };
  const pasted = (found: { url: string }) =>
    url && url !== found.url ? url : null;
  const addKnown = async (known: typeof item.$inferSelect) => {
    await refuseItem(known);
    await addSave(userId, known.id, projectId, {
      ...mine,
      sourceUrl: pasted(known),
    });
    if (!ai || !(await basicItems(userId, known.id)).length) return known;
    // It was saved while the AI was off or failing: describe it now.
    try {
      return await describeAgain(userId, known.id);
    } catch (error) {
      console.error("Describing it again failed, keeping it as it is", error);
      return known;
    }
  };

  if (url) {
    await refuseSites(domainOf(url));
    const known = await findByLink(userId, url);
    if (known) return addKnown(known);
  }

  // Something new to read and describe: that costs, so it counts.
  await use(userId, "describe");
  // Read the page itself (as typed: some sites only answer on "www.").
  const page = link ? await readPage(link) : null;
  const cats = await approvedCategories();
  const wishes = ai ? await instructionsFor(userId, projectId) : undefined;
  // The same page under another address: after redirects, or its main one.
  const address = url && addressOf(url, page);
  if (address && address !== url) {
    const known = await findItem(address);
    if (known) return addKnown(known);
  }

  // What the AI read already, unless the link turns out to be something else.
  let described: Read | null =
    read && (!page || isAbout(page, nameOf(read.output.item.title)))
      ? read
      : null;
  if (ai && !described) {
    try {
      described = await extract(
        { url: input.url, text: input.text, image: input.image, page },
        cats.map((c) => c.slug),
        { payer: userId, instructions: wishes },
      );
    } catch (error) {
      if (!url) throw error;
      if (!(error instanceof AiRefused))
        console.error("AI failed, saving from the page instead", error);
    }
  }
  if (!url && !described) {
    await requireAi(userId);
    throw new UserError(
      "Add a link: without AI, Kepthive saves from the page.",
    );
  }
  const { output, extractor } = described ?? {
    output: {
      item: describeFromPage(url as string, page, input.text),
      mentions: [],
      privateSummary: "",
    },
    extractor: FROM_PAGE,
  };
  // Weaker models sometimes leave these blank: the page's own fill them.
  if (described && url) {
    const fromPage = describeFromPage(url, page, input.text);
    output.item.title = output.item.title.trim() || fromPage.title;
    output.item.summary = output.item.summary.trim() || fromPage.summary;
  }
  // On the hub, everyone sees the item. What came from your words, a picture or
  // a page at another address stays on your save, and the item is described later
  // from its page alone.
  const hub = isHub();
  const elsewhere =
    page !== null && address !== null && !speaksFor(page.url, address);
  const yours =
    hub &&
    Boolean(
      input.text ||
        input.image ||
        read ||
        input.tags?.length ||
        wishes ||
        elsewhere,
    );
  // Your choices win over the AI's.
  if (!hub && !described && input.tags?.length) output.item.tags = input.tags;

  const mentioned = [];
  // What the AI called each of them.
  const names = new Map<string, string>();
  for (const { mentionUrl, thing } of await safeMentions(output.mentions)) {
    if (mentionUrl !== url) {
      const about = await mentionedItem(mentionUrl, thing, cats);
      mentioned.push(about);
      names.set(about.id, thing.title);
    }
  }

  // Without a link, the saved thing is the content's own URL, or what it's about.
  // A tool, product or other site is filed under its own site, not the page
  // you saved. Content (an article, a video...) keeps its own page.
  const isContent =
    CONTENT_TYPES.has(output.item.type) ||
    /^(article|video|book|music)/.test(page?.type ?? "");
  const filed = address && (isContent ? address : homeOf(address));
  const ownUrl =
    filed || (output.item.url ? canonicalUrl(output.item.url) : null);
  if (ownUrl) await refuseSites(domainOf(ownUrl));
  let main: typeof item.$inferSelect | undefined;
  if (!ownUrl) {
    main = mentioned.shift();
  } else if (yours) {
    main = await placeholder(ownUrl);
  } else {
    main = await upsertItem(ownUrl, output.item, cats, filed ? page : null);
  }
  if (!main) {
    throw new LinkNeeded(
      nameOf(output.item.title),
      await sealRead(userId, { output, extractor }),
      isContent ? undefined : await suggestSite(output),
    );
  }

  const mentionedIds = mentioned.map((m) => m.id);
  if (!yours) await addMentions(main.id, mentionedIds);

  const waiting = !main.describedAt;
  const name = (!ownUrl && names.get(main.id)) || output.item.title;
  const title = (yours && waiting && name.trim().slice(0, 200)) || null;
  const created = await addSave(userId, main.id, projectId, {
    ...mine,
    title,
    sourceUrl: pasted(main),
  });
  if (created) {
    if (yours) await addOwnMentions(created.id, mentionedIds);
    const summary = output.privateSummary.trim().slice(0, 2000);
    await db.insert(extraction).values([
      {
        saveId: created.id,
        kind: "metadata",
        content: JSON.stringify(output),
        extractor,
      },
      ...(summary
        ? [
            {
              saveId: created.id,
              kind: "summary" as const,
              content: summary,
              extractor,
            },
          ]
        : []),
    ]);
  }
  if (waiting) describeLater(main.id, userId);
  return { ...main, title: title ?? main.title };
}

/**
 * Items in your library the AI could describe better: filed under "other", and
 * not yet described by the current model. The AI was off or failing when they
 * were saved, or another model couldn't place them.
 */
export async function basicItems(userId: string, itemId?: string) {
  // Anyone's save of the item, as items are shared.
  const described = alias(save, "described");
  const rows = await db
    .select({ id: item.id })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id))
    .innerJoin(category, eq(item.categoryId, category.id))
    .where(
      and(
        eq(save.userId, userId),
        itemId ? eq(item.id, itemId) : undefined,
        // Placeholders are described in the background (see describing.ts).
        isNotNull(item.describedAt),
        notRefused(),
        eq(category.slug, "other"),
        notExists(
          db
            .select({ one: sql`1` })
            .from(extraction)
            .innerJoin(described, eq(described.id, extraction.saveId))
            .where(
              and(
                eq(described.itemId, item.id),
                eq(extraction.kind, "metadata"),
                eq(extraction.extractor, extractorName("extract")),
              ),
            ),
        ),
      ),
    )
    .orderBy(desc(save.createdAt));
  return rows.map((r) => r.id);
}

/**
 * Describes an item in your library again, with AI. Items are shared, so on the
 * hub nothing of yours goes into the description.
 */
export async function describeAgain(userId: string, itemId: string) {
  if (!aiEnabled()) throw new UserError("This needs AI on this instance.");
  await requireAi(userId);
  const [found] = await db
    .select({ save, item })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id))
    .where(and(eq(save.itemId, itemId), eq(save.userId, userId)));
  if (!found) throw new UserError("Save not found.");

  await use(userId, "describe");
  const hub = isHub();
  const { url } = found.item;
  const saveId = found.save.id;
  const [summarised] = await db
    .select({ id: extraction.id })
    .from(extraction)
    .where(and(eq(extraction.saveId, saveId), eq(extraction.kind, "summary")))
    .limit(1);
  const page = await readItem(found.item);
  const cats = await approvedCategories();
  const { output, extractor } = await extract(
    { url, page, text: (!hub && found.save.note) || undefined },
    cats.map((c) => c.slug),
    {
      payer: userId,
      // A summary you already have stays, so there's no need to wait for one.
      summary: !summarised,
      instructions: hub
        ? undefined
        : await instructionsFor(userId, found.save.projectId),
    },
  );

  const isOther = (id: string) =>
    cats.find((c) => c.id === id)?.slug === "other";
  const topics = resolveTopics(output.item.topics, cats);
  // Topics the AI can't improve on stay, and on the hub so do those already
  // there: people who shared the item may have picked them.
  const keepTopics =
    isOther(topics[0]) || (hub && !isOther(found.item.categoryId));
  const details = itemDetails(url, output.item, page);
  const [updated] = await db
    .update(item)
    .set({
      ...details,
      title: output.item.title.trim() ? details.title : found.item.title,
      summary: details.summary.trim() || found.item.summary,
      ...(!keepTopics && { categoryId: topics[0] }),
      describedAt: new Date(),
    })
    .where(eq(item.id, itemId))
    .returning();
  if (!keepTopics) {
    await db.delete(itemTopic).where(eq(itemTopic.itemId, itemId));
    await setItemTopics(itemId, topics);
  }

  const mentionedIds = [];
  for (const { mentionUrl, thing } of await safeMentions(output.mentions)) {
    if (mentionUrl === url) continue;
    mentionedIds.push((await mentionedItem(mentionUrl, thing, cats)).id);
  }
  await addMentions(itemId, mentionedIds);

  await db.insert(extraction).values({
    saveId,
    kind: "metadata",
    content: JSON.stringify(output),
    extractor,
  });
  const summary = output.privateSummary.trim().slice(0, 2000);
  if (summary) await addSummary(saveId, summary, extractor);
  return updated;
}

/**
 * Writes (or rewrites) your private summary of a save, following your
 * instructions. Used for links that were already known, and older saves.
 */
export async function summariseSave(userId: string, saveId: string) {
  if (!aiEnabled()) throw new UserError("Summaries need AI on this instance.");
  await requireAi(userId);
  await use(userId, "summary");
  const [found] = await db
    .select({ save, item })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id))
    .where(and(eq(save.id, saveId), eq(save.userId, userId)));
  if (!found) throw new UserError("Save not found.");

  const page = await readItem(found.item);
  const content = await summarise(
    {
      url: found.item.url,
      text: [
        found.save.title ?? found.item.title,
        found.item.summary,
        found.save.note,
      ]
        .filter(Boolean)
        .join("\n"),
      page,
    },
    userId,
    await instructionsFor(userId, found.save.projectId),
  );
  if (!content) throw new UserError("Couldn't summarise that. Try again.");
  await addSummary(saveId, content, extractorName("summarise"));
}

/** Adds a private summary. It changes the save, so it's synced again. */
async function addSummary(saveId: string, content: string, extractor: string) {
  await db
    .insert(extraction)
    .values({ saveId, kind: "summary", content, extractor });
  await db
    .update(save)
    .set({ updatedAt: new Date() })
    .where(eq(save.id, saveId));
}

/**
 * Saves a known item, e.g. a tool mentioned in a post you saved. title: what you
 * call it, while its page hasn't said.
 */
export async function saveItem(
  userId: string,
  itemId: string,
  projectId: string | null = null,
  title?: string | null,
) {
  await addSave(userId, itemId, projectId, { title });
}

const updateSchema = z.object({
  status: z.enum(SAVE_STATUSES),
  note: z.string().max(5000).optional(),
  tags: z.string().max(500).optional(),
});

export async function updateSave(userId: string, id: string, form: FormData) {
  const parsed = updateSchema.safeParse(fields(form));
  if (!parsed.success)
    throw new UserError("The tags or the note are too long.");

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
 * project's saves. With ids, only those saves.
 */
export async function listSaves(
  userId: string,
  projectId?: string | null,
  ids?: string[],
) {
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
    .where(
      and(eq(save.userId, userId), inProject, ids && inArray(save.id, ids)),
    )
    .orderBy(desc(save.createdAt));

  const itemIds = saves.map((s) => s.item.id);
  const mentions = await mentionsOf(saves.map((s) => s.save));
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

  const topics = await topicsOf(itemIds);
  const [problems, reported] = await Promise.all([
    problemsAmong(saves.flatMap((s) => hostsOf(s.item))),
    reportedAmong(userId, itemIds),
  ]);
  return saves.map((s) => ({
    ...s,
    item: { ...s.item, title: s.save.title ?? s.item.title },
    // What it's called without your own words.
    sharedTitle: s.item.title,
    // The dangerous site it's on or leads to, if any.
    danger: dangerIn(problems, s.item),
    // Why it couldn't be saved now: found out, or decided, after it was.
    refused:
      refusedIn(problems, s.item)?.why ??
      (isAdult(s.item) ? ("adult" as const) : null),
    // What you reported it for, if you did.
    reported: reported.get(s.item.id) ?? null,
    topics: topics.get(s.item.id) ?? [],
    // Newest first, so the first match is the latest summary.
    summary: summaries.find((x) => x.saveId === s.save.id)?.content ?? null,
    mentions: mentions
      .filter((m) => m.itemId === s.item.id)
      .map((m) => ({
        ...m.item,
        saved: savedIds.has(m.item.id),
        fromPage: m.fromPage,
      })),
  }));
}

/** The latest private summary of your save, if it has one. */
export async function getSummary(userId: string, saveId: string) {
  const [latest] = await db
    .select({ content: extraction.content })
    .from(extraction)
    .innerJoin(save, eq(extraction.saveId, save.id))
    .where(
      and(
        eq(save.id, saveId),
        eq(save.userId, userId),
        eq(extraction.kind, "summary"),
      ),
    )
    .orderBy(desc(extraction.createdAt))
    .limit(1);
  return latest?.content ?? null;
}

/** What one of your saves mentions, as in your library. */
export async function listMentions(userId: string, saveId: string) {
  const [found] = await listSaves(userId, undefined, [saveId]);
  return found?.mentions ?? [];
}

/** The tags on your saves, the ones you use most first. */
export async function listTags(userId: string) {
  const tag = sql<string>`unnest(${save.tags})`.as("tag");
  const used = db
    .select({ tag })
    .from(save)
    .where(eq(save.userId, userId))
    .as("used");
  const rows = await db
    .select({ tag: used.tag })
    .from(used)
    .groupBy(used.tag)
    .orderBy(desc(count()), used.tag);
  return rows.map((row) => row.tag);
}

export async function getSave(userId: string, itemId: string) {
  const [found] = await db
    .select()
    .from(save)
    .where(and(eq(save.userId, userId), eq(save.itemId, itemId)));
  return found ?? null;
}
