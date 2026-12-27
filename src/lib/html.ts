// Reads parts of a web page. Pages come from anyone, and one can be made to keep
// a careless pattern busy for minutes, and the whole site with it. So everything
// here goes through a page once, however it's written.

/** Every tag that starts like this, up to its ">". */
export function tagsOf(html: string, start: RegExp) {
  const tags: string[] = [];
  let from = 0;
  for (const { index } of html.matchAll(start)) {
    if (index < from) continue;
    const end = html.indexOf(">", index);
    if (end < 0) break;
    from = end + 1;
    tags.push(html.slice(index, from));
  }
  return tags;
}

/** What's in the page's <title>. */
export function titleOf(html: string) {
  const start = html.search(/<title\b/i);
  const open = start < 0 ? -1 : html.indexOf(">", start);
  if (open < 0) return undefined;
  const rest = html.slice(open + 1);
  const end = rest.search(/<\/title/i);
  return end < 0 ? undefined : rest.slice(0, end);
}

// Parts without text to read, and how each ends, up to its ">". Browsers also end
// them at "--!>" and "</script >".
const ENDS = {
  "!--": /--!?>/g,
  script: /<\/script\b/gi,
  style: /<\/style\b/gi,
  noscript: /<\/noscript\b/gi,
  svg: /<\/svg\b/gi,
  nav: /<\/nav\b/gi,
  footer: /<\/footer\b/gi,
  header: /<\/header\b/gi,
  form: /<\/form\b/gi,
};

const COMMENTS = /<(!--)/g;
const UNREAD =
  /<(?:(!--)|(script|style|noscript|svg|nav|footer|header|form)\b)/gi;

/** The page without these parts. One that never ends is left in. */
function without(html: string, parts: RegExp) {
  const endless = new Set<string>();
  let kept = "";
  let from = 0;
  for (const found of html.matchAll(parts)) {
    const name = (found[1] ?? found[2]).toLowerCase() as keyof typeof ENDS;
    if (found.index < from || endless.has(name)) continue;
    // A copy, as it remembers how far it got.
    const end = new RegExp(ENDS[name]);
    end.lastIndex = found.index + found[0].length;
    const close = end.test(html) ? html.indexOf(">", end.lastIndex - 1) : -1;
    if (close < 0) {
      endless.add(name);
      continue;
    }
    kept += `${html.slice(from, found.index)} `;
    from = close + 1;
  }
  return kept + html.slice(from);
}

export const withoutComments = (html: string) => without(html, COMMENTS);

/** The text people read, without tags. */
export const textOf = (html: string) =>
  without(html, UNREAD)
    .split("<")
    .map((part, i) => (i ? part.slice(part.indexOf(">") + 1) : part))
    .join(" ");
