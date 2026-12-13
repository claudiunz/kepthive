/**
 * Reads a public web page for the AI: its title, description, citation tags
 * and the start of its text. Returns null if the page can't be read; saving
 * then continues with just the link.
 */

const TIMEOUT_MS = 8000;
const MAX_BYTES = 1_000_000;
const MAX_TEXT = 6000;
const MAX_REDIRECTS = 5;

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

export async function readPage(input: string): Promise<Page | null> {
  try {
    let url = new URL(input.includes("://") ? input : `https://${input}`);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertPublic(url);
      const response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          accept: "text/html,application/xhtml+xml",
          "user-agent":
            "Mozilla/5.0 (compatible; Kepthive/1.0; +https://github.com/claudiunz/kepthive)",
        },
      });
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        url = new URL(location, url);
        continue;
      }
      if (!response.ok) return null;
      if (!response.headers.get("content-type")?.includes("html")) return null;
      return parse(await readCapped(response), url);
    }
    return null;
  } catch {
    return null;
  }
}

/** Refuses anything but http(s) on a public address, including after redirects. */
async function assertPublic(url: URL) {
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Not a web link");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    host === "localhost" ||
    /\.(localhost|local|internal|home|lan)$/.test(host) ||
    isPrivateAddress(host)
  ) {
    throw new Error("Not a public address");
  }
  // Workers can't reach private networks. Elsewhere (Docker, Node), check what
  // the name resolves to, so a public-looking name can't point inside.
  if (navigator.userAgent !== "Cloudflare-Workers" && !/^[\d.:]+$/.test(host)) {
    const { lookup } = await import("node:dns/promises");
    const addresses = await lookup(host, { all: true });
    if (addresses.some((a) => isPrivateAddress(a.address))) {
      throw new Error("Not a public address");
    }
  }
}

export function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase();
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateAddress(mapped[1]);

  const v4 = ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
      (a === 169 && b === 254) || // link-local, cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && Number(v4[3]) === 0) || // protocol assignments
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224 // multicast and reserved
    );
  }
  if (ip.includes(":")) {
    return (
      ip === "::" ||
      ip === "::1" ||
      /^f[cd]/.test(ip) || // unique local
      /^fe[89ab]/.test(ip) // link-local
    );
  }
  return false;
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

function parse(html: string, url: URL): Page {
  // <meta name|property="x" content="y">, in either attribute order.
  const meta = new Map<string, string[]>();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const key = tag.match(/\b(?:name|property)\s*=\s*["']([^"']+)["']/i)?.[1];
    const content = tag.match(/\bcontent\s*=\s*("([^"]*)"|'([^']*)')/i);
    const value = clean(content?.[2] ?? content?.[3]);
    if (!key || !value) continue;
    const name = key.toLowerCase();
    meta.set(name, [...(meta.get(name) ?? []), value]);
  }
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
