const TRACKING_PARAMS =
  /^(utm_.+|fbclid|gclid|dclid|msclkid|igsh|igshid|mibextid|si|ref_src|ref_url)$/;

/**
 * One URL per thing: https, no "www.", no tracking params, no fragment,
 * no trailing slash. Returns null for anything that isn't a web link.
 */
export function canonicalUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.includes("://") ? input : `https://${input}`);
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

export function domainOf(url: string) {
  return new URL(url).hostname;
}

/** The DOI in a DOI, doi.org link or "doi:" string, normalised to lowercase. */
export function doiOf(input: string) {
  const match = input.match(/\b(10\.\d{4,9}\/[^\s"<>]+)/);
  return match ? match[1].replace(/[.,;]$/, "").toLowerCase() : null;
}
