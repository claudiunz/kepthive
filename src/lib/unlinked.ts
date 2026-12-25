import { createHmac, timingSafeEqual } from "node:crypto";
import type { Extraction } from "./ai";
import { auth } from "./auth";
import { type Page, readPage } from "./pages";
import { addressOf, homeOf } from "./urls";
import { UserError } from "./utils";

/*
 * When a screenshot or caption shows no link: the form asks for one, and sends
 * back what the AI already read, so the save needs no second AI call. It's
 * signed, because an item's details are public on the hub: nobody can write
 * their own and pass them off as the AI's.
 */

const HOUR = 60 * 60 * 1000;

export type Read = { output: Extraction; extractor: string };

/** A likely website, for the person to confirm. Never saved without them. */
export type Suggestion = { url: string; title: string };

/** The AI described it, but it needs a link. */
export class LinkNeeded extends UserError {
  constructor(
    name: string,
    readonly read: string,
    readonly suggestion?: Suggestion,
  ) {
    super(`This looks like ${name}. What's its link?`);
  }
}

async function sign(payload: string) {
  const { secret } = await auth.$context;
  return createHmac("sha256", secret).update(`read:${payload}`).digest();
}

/** What the AI read, for this person to send back within the hour. */
export async function sealRead(userId: string, read: Read) {
  const payload = Buffer.from(
    JSON.stringify({ ...read, userId, expires: Date.now() + HOUR }),
  ).toString("base64url");
  return `${payload}.${(await sign(payload)).toString("base64url")}`;
}

/** What sealRead sealed, or null if it's old, someone else's or changed. */
export async function openRead(
  userId: string,
  sealed?: string,
): Promise<Read | null> {
  const [payload, signature] = sealed?.split(".") ?? [];
  if (!payload || !signature) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = await sign(payload);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return null;
  const { output, extractor, ...rest } = JSON.parse(
    Buffer.from(payload, "base64url").toString(),
  );
  return rest.userId === userId && rest.expires > Date.now()
    ? { output, extractor }
    : null;
}

/** "CoChat: the AI research assistant" -> "CoChat" */
export const nameOf = (title: string) =>
  title
    .trim()
    .split(/:\s|\s[-–—|·]\s/)[0]
    .slice(0, 80);

const squash = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Whether a page is about something with this name. */
export const isAbout = (page: Page, name: string) =>
  squash(
    [page.title, page.siteName, page.description, page.url, page.text].join(
      " ",
    ),
  ).includes(squash(name));

const ENDINGS = ["com", "ai", "app", "io", "co", "org"];

/**
 * Looks for a tool's own website by trying its name with common endings. Many
 * names belong to several sites, or to one that's for sale, so the page must
 * have the name in its title and share words with what the AI read.
 */
export async function suggestSite({
  item,
}: Extraction): Promise<Suggestion | undefined> {
  const name = squash(nameOf(item.title));
  if (!/^[a-z0-9]{3,30}$/.test(name)) return;
  const words = new Set(
    `${item.title} ${item.summary} ${item.tags.join(" ")}`
      .toLowerCase()
      .match(/[a-z]{4,}/g)
      ?.filter((word) => word !== name),
  );
  // "CoChat AI" is more likely cochat.ai than cochatai.com.
  const short = name.replace(/(?<=...)ai$/, "");
  const hosts = new Set(ENDINGS.map((ending) => `${name}.${ending}`));
  if (short !== name) hosts.add(`${short}.ai`);

  const found = await Promise.all(
    [...hosts].map(async (host) => {
      // Nor suggest a dangerous site.
      const page = await readPage(`https://${host}`, 4000).catch(() => null);
      const title = page?.title ?? "";
      if (!page || !squash(`${title} ${page.siteName}`).includes(short)) return;
      const text = `${title} ${page.description} ${page.text}`.toLowerCase();
      const shared = [...words].filter((word) => text.includes(word)).length;
      const url = homeOf(addressOf(`https://${host}/`, page));
      return { url, title: title.slice(0, 120), shared };
    }),
  );
  const [best] = found
    .filter((site) => site !== undefined)
    .filter((site) => site.shared >= 2)
    .sort((a, b) => b.shared - a.shared);
  return best && { url: best.url, title: best.title };
}
