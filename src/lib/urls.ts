const TRACKING_PARAMS =
  /^(utm_.+|fbclid|gclid|dclid|msclkid|igsh|igshid|mibextid|si|ref_src|ref_url)$/;

/**
 * One URL per thing: https, no "www.", no tracking params, no fragment,
 * no trailing slash. Returns null for anything that isn't a web link.
 */
export function canonicalUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(withScheme(input));
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  url.protocol = "https:";
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
  }
  url.pathname = url.pathname.replace(/\/+$/, "");
  return url.toString();
}

/** A link as typed, but always a full web address: "a.com" -> "https://a.com" */
export const withScheme = (link: string) =>
  link.includes("://") ? link : `https://${link}`;

/** Whether two links are on the same site: the same host, or one inside the other. */
export function sameSite(a: string, b: string) {
  const [x, y] = [domainOf(a), domainOf(b)];
  return x === y || x.endsWith(`.${y}`) || y.endsWith(`.${x}`);
}

const lastSegment = (path: string) => path.split("/").filter(Boolean).at(-1);

/**
 * Whether a page's declared main address is the same page in another form:
 * without its query, on www or m., its AMP version, or moved with the same
 * slug. Not a category or home page that a site points every page at.
 */
function samePage(declared: string, landed: string) {
  const [a, b] = [new URL(declared).pathname, new URL(landed).pathname];
  if (a === b) return true;
  if (b.replace(/\/amp$/, "") === a) return true;
  const slug = lastSegment(b);
  return slug !== undefined && slug === lastSegment(a);
}

/**
 * The address to file a saved link under: where it ended up after redirects,
 * or the page's own main address when it's the same page on the same site.
 */
export function addressOf(
  link: string,
  page?: { url: string; canonical?: string } | null,
) {
  const landed = (page && canonicalUrl(page.url)) || link;
  const declared = page?.canonical && canonicalUrl(page.canonical);
  return declared && sameSite(declared, landed) && samePage(declared, landed)
    ? declared
    : landed;
}

/**
 * Whether what a page says can describe the address it's filed under: only when
 * that's the page itself, maybe without its query. A page can name any address
 * of its site as its main one, also one that's someone else's.
 */
export function speaksFor(landed: string, address: string) {
  const [a, b] = [new URL(canonicalUrl(landed) ?? landed), new URL(address)];
  return a.host === b.host && a.pathname === b.pathname;
}

// Platforms where every page is a different thing, never one tool's own site.
const SHARED_HOSTS =
  /(^|\.)(github\.com|gitlab\.com|bitbucket\.org|huggingface\.co|youtube\.com|youtu\.be|vimeo\.com|medium\.com|substack\.com|reddit\.com|x\.com|twitter\.com|facebook\.com|instagram\.com|tiktok\.com|linkedin\.com|threads\.net|producthunt\.com|apps\.apple\.com|play\.google\.com|chromewebstore\.google\.com|notion\.site|vercel\.app|netlify\.app|github\.io|pages\.dev|wikipedia\.org|arxiv\.org|doi\.org)$/;

/** Whether a site is a platform, where anyone can publish. */
export const isPlatform = (host: string) => SHARED_HOSTS.test(host);

// Sites with more than one address, such as one for short links.
const SAME_SITE = [
  ["reddit.com", "redd.it"],
  ["youtube.com", "youtu.be", "youtube-nocookie.com"],
  ["x.com", "twitter.com"],
  ["facebook.com", "fb.com", "fb.me", "fb.watch"],
  ["instagram.com", "instagr.am"],
];

/** All the addresses of a site, this one first. */
export const addressesOf = (host: string) => [
  ...new Set([host, ...(SAME_SITE.find((s) => s.includes(host)) ?? [])]),
];

/** A host and all it's under: old.reddit.com, then reddit.com. */
export function lineage(host: string) {
  const parts = host.split(".");
  return parts.slice(0, -1).map((_, i) => parts.slice(i).join("."));
}

// A site's own pages about itself, rather than things on it.
const SITE_PAGES =
  /^\/(home|index(\.html?)?|pricing|plans|features|about|download|downloads|app|product|enterprise|teams|business|signup|sign-up|login|get-started|start)$/i;

/**
 * Where a site's own page belongs: its home page, e.g. mindvideo.ai/home or
 * descript.com/pricing is the site itself. Any other page (a product, a blog
 * post) keeps its own address, so a brand's products or a blog's posts stay
 * separate items.
 */
export function homeOf(address: string) {
  const url = new URL(address);
  if (SHARED_HOSTS.test(url.hostname) || !SITE_PAGES.test(url.pathname)) {
    return address;
  }
  return canonicalUrl(url.origin) ?? address;
}

export function domainOf(url: string) {
  return new URL(url).hostname;
}

/** The DOI in a DOI, doi.org link or "doi:" string, normalised to lowercase. */
export function doiOf(input: string) {
  const match = input.match(/\b(10\.\d{4,9}\/[^\s"<>]+)/);
  return match ? match[1].replace(/[.,;]$/, "").toLowerCase() : null;
}
