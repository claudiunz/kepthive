import * as http from "node:http";
import * as https from "node:https";
import { Readable } from "node:stream";
import { lookupPublic, publicUrl } from "./public-url";
import { RefusedSite, refuseLabelled, refuseSites } from "./sites";
import { canonicalUrl, domainOf } from "./urls";

/**
 * Reads a public web page for the AI: its title, description, citation tags
 * and the start of its text. Returns null if the page can't be read; saving
 * then continues with just the link. Throws a RefusedSite, without opening it,
 * if the link is on a refused site or redirects to one, and also if the page
 * labels itself as for adults where those aren't allowed.
 */

const TIMEOUT_MS = 8000;
const MAX_BYTES = 1_000_000;
const MAX_TEXT = 6000;
const MAX_REDIRECTS = 5;
const SIGN_IN = /\/(login|signin|sign-in)(\.php)?(\/|$)/i;

export type Page = {
  // Where the link ended up, after redirects.
  url: string;
  // The address the page says is its main one: <link rel="canonical"> or og:url.
  canonical?: string;
  title?: string;
  description?: string;
  siteName?: string;
  // og:type, e.g. "article", "video.other", "book".
  type?: string;
  imageUrl?: string;
  // Citation tags, used by Google Scholar and most journals and preprint servers.
  authors: string[];
  published?: string;
  publisher?: string;
  doi?: string;
  text: string;
};

const siteOf = (url: URL) => domainOf(canonicalUrl(url.href) ?? url.href);

export async function readPage(
  input: string,
  timeout = TIMEOUT_MS,
): Promise<Page | null> {
  try {
    let url = new URL(input.includes("://") ? input : `https://${input}`);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await refuseSites(siteOf(url));
      const response = await fetchPublic(url, {
        signal: AbortSignal.timeout(timeout),
        headers: {
          accept: "text/html,application/xhtml+xml",
          "user-agent":
            "Mozilla/5.0 (compatible; Kepthive/1.0; +https://github.com/claudiunz/kepthive)",
        },
      });
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        const next = new URL(location, url);
        // Sent to sign in, like Facebook does: that page isn't what was saved.
        if (SIGN_IN.test(next.pathname) && !SIGN_IN.test(url.pathname))
          return null;
        url = next;
        continue;
      }
      if (!response.ok) return null;
      const rating = response.headers.get("rating");
      if (rating && isAdultRating(rating)) await refuseLabelled(siteOf(url));
      if (!response.headers.get("content-type")?.includes("html")) return null;
      const html = await readCapped(response);
      const meta = metaTags(html);
      if (meta.get("rating")?.some(isAdultRating))
        await refuseLabelled(siteOf(url));
      return parse(html, meta, url);
    }
    return null;
  } catch (error) {
    if (error instanceof RefusedSite) throw error;
    return null;
  }
}

/** Requests a public address, without following redirects. Throws for others. */
async function fetchPublic(
  url: URL,
  options: { signal: AbortSignal; headers: Record<string, string> },
) {
  const address = publicUrl(url);
  // Workers can't reach private networks. Elsewhere (Docker, Node), a
  // public-looking name could point inside, so that's checked as it connects.
  if (navigator.userAgent === "Cloudflare-Workers") {
    return fetch(address, { ...options, redirect: "manual" });
  }
  const { get } = address.protocol === "https:" ? https : http;
  const message = await new Promise<http.IncomingMessage>((resolve, reject) => {
    // Unlike fetch, this doesn't unpack compressed pages: ask for plain ones.
    const headers = { ...options.headers, "accept-encoding": "identity" };
    get(address, { ...options, headers, lookup: lookupPublic }, resolve).on(
      "error",
      reject,
    );
  });
  const { location, "content-type": type, rating } = message.headers;
  return new Response(Readable.toWeb(message) as ReadableStream, {
    status: message.statusCode,
    headers: {
      ...(location && { location }),
      ...(type && { "content-type": type }),
      ...(rating && { rating: String(rating) }),
    },
  });
}

async function readCapped(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  return new TextDecoder().decode(concat(chunks));
}

function concat(chunks: Uint8Array[]) {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decode(text: string) {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n =
        code[1] === "x" || code[1] === "X"
          ? Number.parseInt(code.slice(2), 16)
          : Number(code.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000
        ? String.fromCodePoint(n)
        : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

const clean = (text?: string) =>
  text ? decode(text).replace(/\s+/g, " ").trim() || undefined : undefined;

/** The page's <meta name|property="x" content="y"> tags, by lowercase name. */
function metaTags(html: string) {
  const meta = new Map<string, string[]>();
  const live = html.replace(/<!--[\s\S]*?-->/g, " ");
  for (const [tag] of live.matchAll(/<meta\b[^>]*>/gi)) {
    const name = (
      attribute(tag, "name") ?? attribute(tag, "property")
    )?.toLowerCase();
    const value = clean(attribute(tag, "content"));
    if (name && value) meta.set(name, [...(meta.get(name) ?? []), value]);
  }
  return meta;
}

/** An attribute of a tag: x="y", x='y' or, on minified pages, x=y. */
const attribute = (tag: string, name: string) =>
  tag
    .match(
      new RegExp(
        `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
        "i",
      ),
    )
    ?.slice(1)
    .find((value) => value !== undefined);

/**
 * What sites for adults put in a "rating" meta tag or header, so filters can
 * tell: https://www.rtalabel.org and
 * https://developers.google.com/search/docs/specialty/explicit/guidelines
 */
const ADULT_RATINGS = new Set([
  "adult",
  "mature",
  "rta-5042-1996-1400-1577-rta",
]);

const isAdultRating = (rating: string) =>
  rating.split(",").some((r) => ADULT_RATINGS.has(r.trim().toLowerCase()));

function parse(html: string, meta: Map<string, string[]>, url: URL): Page {
  const first = (...names: string[]) =>
    names.map((n) => meta.get(n)?.[0]).find(Boolean);

  // <link rel="canonical" href="...">, in either attribute order.
  const canonicalTag = [...html.matchAll(/<link\b[^>]*>/gi)]
    .map(([tag]) => tag)
    .find((tag) => /\brel\s*=\s*["']?canonical\b/i.test(tag));
  const canonicalHref =
    canonicalTag
      ?.match(/\bhref\s*=\s*("([^"]*)"|'([^']*)')/i)
      ?.slice(2, 4)
      .find(Boolean) ?? first("og:url");
  let canonical: string | undefined;
  try {
    canonical = canonicalHref
      ? new URL(decode(canonicalHref), url).toString()
      : undefined;
  } catch {}

  const image = first("og:image", "twitter:image");
  let imageUrl: string | undefined;
  try {
    imageUrl = image ? new URL(image, url).toString() : undefined;
  } catch {}

  const text = decode(
    html
      .replace(
        /<(script|style|noscript|svg|nav|footer|header|form)\b[\s\S]*?<\/\1>/gi,
        " ",
      )
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TEXT);

  return {
    url: url.toString(),
    canonical,
    title:
      first("citation_title", "og:title", "twitter:title") ??
      clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]),
    description: first("og:description", "description", "twitter:description"),
    siteName: first("og:site_name"),
    type: first("og:type")?.toLowerCase(),
    imageUrl: imageUrl?.startsWith("https://") ? imageUrl : undefined,
    authors: meta.get("citation_author") ?? meta.get("dc.creator") ?? [],
    published: first(
      "citation_publication_date",
      "citation_date",
      "article:published_time",
      "dc.date",
    ),
    publisher: first(
      "citation_journal_title",
      "citation_publisher",
      "og:site_name",
    ),
    doi: first("citation_doi", "dc.identifier"),
    text,
  };
}
