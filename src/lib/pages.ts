/**
 * Reads a public web page for the AI: its title, description, citation tags
 * and the start of its text. Returns null if the page can't be read; saving
 * then continues with just the link.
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

export async function readPage(
  input: string,
  timeout = TIMEOUT_MS,
): Promise<Page | null> {
  try {
    let url = new URL(input.includes("://") ? input : `https://${input}`);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertPublic(url);
      const response = await fetch(url, {
        redirect: "manual",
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
  const host = url.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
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
  const v6 = ip.includes(":") ? ipv6Groups(ip) : null;
  if (v6) return isPrivateV6(v6);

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
  // Not an address we understand: refuse rather than guess.
  return ip.includes(":");
}

/**
 * IPv6 can carry an IPv4 address, and URLs write it in hex: the browser and
 * Node turn [::ffff:169.254.169.254] into [::ffff:a9fe:a9fe]. Check the IPv4
 * inside, whichever way it's written.
 */
function isPrivateV6(g: number[]): boolean {
  const v4 = (hi: number, lo: number) =>
    isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  const zero = (from: number, to: number) =>
    g.slice(from, to).every((n) => n === 0);

  if (zero(0, 5) && (g[5] === 0 || g[5] === 0xffff)) return v4(g[6], g[7]); // ::a.b.c.d, ::ffff:a.b.c.d, ::, ::1
  if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return v4(g[6], g[7]); // NAT64
  if (g[0] === 0x2002) return v4(g[1], g[2]); // 6to4
  return (
    (g[0] & 0xfe00) === 0xfc00 || // unique local
    (g[0] & 0xff80) === 0xfe80 || // link-local and old site-local
    (g[0] & 0xff00) === 0xff00 // multicast
  );
}

/** The eight 16-bit groups of an IPv6 address, or null if it isn't one. */
function ipv6Groups(ip: string): number[] | null {
  let text = ip.replace(/%.*$/, ""); // zone, e.g. fe80::1%eth0
  const dotted = text.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(2).map(Number);
    text = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const parts = [...head, ...Array(missing).fill("0"), ...tail];
  if (!parts.every((p) => /^[0-9a-f]{1,4}$/.test(p))) return null;
  return parts.map((p) => Number.parseInt(p, 16));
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
