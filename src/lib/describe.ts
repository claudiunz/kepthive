import type { ITEM_TYPES } from "@/db/schema";
import type { ExtractedThing } from "./ai";
import type { Page } from "./pages";

type ItemType = (typeof ITEM_TYPES)[number];

// Matched against "host/path", without "www." or "m.".
const SITES: [RegExp, ItemType][] = [
  [/^(github\.com|gitlab\.com|codeberg\.org)\/[^/]+\/[^/]+/, "repo"],
  [/^(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com)\//, "video"],
  [/^(facebook\.com|instagram\.com)\/(reels?|watch|share\/[rv])\b/, "video"],
  [
    /^(facebook\.com|instagram\.com|x\.com|twitter\.com|threads\.(net|com)|bsky\.app|reddit\.com|linkedin\.com|news\.ycombinator\.com)\//,
    "post",
  ],
  [
    /^(arxiv\.org|doi\.org|biorxiv\.org|medrxiv\.org|pubmed\.ncbi\.nlm\.nih\.gov|semanticscholar\.org|openreview\.net)\//,
    "paper",
  ],
  [/^(coursera\.org|udemy\.com|edx\.org|khanacademy\.org)\//, "course"],
  [/^(goodreads\.com|openlibrary\.org)\//, "book"],
  [/^(google\.com\/maps|maps\.google\.com|maps\.app\.goo\.gl)\b/, "place"],
];

/** The kind of thing a link is, from its site and the page's own tags. */
export function guessType(url: string, page: Page | null): ItemType {
  const { host, pathname } = new URL(url);
  const key = `${host.replace(/^(www|m)\./, "")}${pathname}`;
  const site = SITES.find(([pattern]) => pattern.test(key));
  if (site) return site[1];

  const ogType = page?.type ?? "";
  if (page?.doi || ogType === "scholarlyarticle") return "paper";
  if (ogType.startsWith("video")) return "video";
  if (ogType === "book" || ogType === "product") return ogType;
  if (ogType === "article") return "article";
  // A site's home page is usually the tool or product itself.
  return pathname === "/" ? "tool" : "other";
}

/** "2017/06/12" or "2017-06-12T10:00:00Z" -> "2017-06-12" */
function isoDate(value?: string) {
  const match = value?.match(/^(\d{4})(?:[-/](\d{2}))?(?:[-/](\d{2}))?/);
  return match ? match.slice(1).filter(Boolean).join("-") : null;
}

/** Whether a page's title says what it is. Login walls and app shells only give the site's name. */
export const isNamed = (page: Page | null) =>
  Boolean(page?.title) &&
  page?.title !== page?.siteName &&
  !/^(facebook|instagram|x|threads|tiktok|linkedin|reddit)$|^(log ?in|sign in)\b/i.test(
    page?.title ?? "",
  );

/**
 * Describes a link from its page alone: used when there is no AI, or when the
 * AI fails, so saving always works.
 */
export function describeFromPage(
  url: string,
  page: Page | null,
  text?: string,
): ExtractedThing {
  const { host, pathname } = new URL(url);
  const firstLine = text?.trim().split("\n")[0]?.slice(0, 200);
  const pageTitle = page?.title;
  return {
    url,
    type: guessType(url, page),
    title:
      // Your caption says more than a site's name.
      (isNamed(page) ? pageTitle : firstLine || pageTitle) ||
      `${host}${pathname}`.replace(/\/$/, ""),
    summary: (page?.description ?? "").slice(0, 200),
    authors: page?.authors ?? [],
    published: isoDate(page?.published),
    publisher: page?.publisher ?? page?.siteName ?? null,
    doi: page?.doi ?? null,
    topics: ["other"],
    tags: [],
  };
}

/** The first web link in some text, e.g. a caption pasted with its link. */
export const firstLink = (text?: string) =>
  text?.match(/https?:\/\/[^\s<>"')\]]+/)?.[0].replace(/[.,;:!?]+$/, "");
