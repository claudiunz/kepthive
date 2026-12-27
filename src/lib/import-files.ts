import type { SaveStatus } from "@/db/schema";

// Reads the files other apps export: browser bookmarks (and the HTML exports
// of Pocket, Raindrop and Karakeep, which use the same format), Pocket and
// Raindrop CSV, and Karakeep JSON. Only reads: nothing is fetched or saved.

export type ImportedLink = {
  url: string;
  title?: string;
  note?: string;
  tags: string[];
  // The folder or collection it was in, e.g. "Recipes", for a project.
  folder?: string;
  status: SaveStatus;
  addedAt?: Date;
};

export type ParsedFile = { source: string; links: ImportedLink[] };

// Folders every browser has, which say nothing about the links in them.
const ROOT_FOLDERS = new Set(
  [
    "bookmarks",
    "bookmarks bar",
    "bookmarks toolbar",
    "bookmarks menu",
    "favorites",
    "favourites",
    "favorites bar",
    "other bookmarks",
    "mobile bookmarks",
    "menu",
    "toolbar",
    "imported",
    "unsorted",
    "unread",
    "read archive",
  ].map((f) => f.toLowerCase()),
);

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const decode = (text: string) =>
  text
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
      if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? match;
      const n =
        code[1].toLowerCase() === "x"
          ? Number.parseInt(code.slice(2), 16)
          : Number(code.slice(1));
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : match;
    })
    .replace(/\s+/g, " ")
    .trim();

/** The text between the tags. It's split at every "<", so no tag can be left. */
const textOf = (html: string) => decode(html.split(/<[^>]*>|</).join(""));

const splitTags = (text: string | undefined, separator: RegExp = /[,|]/) =>
  [
    ...new Set(
      (text ?? "")
        .split(separator)
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t && t.length <= 50),
    ),
  ].slice(0, 10);

/** A date from seconds, milliseconds or an ISO string. */
function dateOf(value: unknown) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  const date = Number.isFinite(n)
    ? new Date(n > 1e11 ? n : n * 1000)
    : new Date(String(value));
  const time = date.getTime();
  return time > Date.UTC(1995, 0) && time <= Date.now() ? date : undefined;
}

const attribute = (attributes: string, name: string) =>
  attributes
    .match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"))
    ?.slice(2, 4)
    .find((v) => v !== undefined);

/**
 * Browser bookmarks (the Netscape format every browser exports), and Pocket's
 * older HTML export. The innermost folders become the folder and tags.
 */
function parseBookmarks(html: string): ImportedLink[] {
  const links: ImportedLink[] = [];
  const folders: (string | null)[] = [];
  let pending: string | null = null;
  // Pocket's sections: "Unread" and "Read Archive".
  let section: SaveStatus = "later";
  let last: ImportedLink | undefined;

  // A name ends before the next one starts, and has a longest length: looking
  // further for the end of each would take minutes in a file without any.
  const tokens =
    /<dl\b[^<>]*>|<\/dl>|<ul\b[^<>]*>|<\/ul>|<h([1-6])\b[^<>]*>((?:(?!<h[1-6]\b|<\/h\1>)[\s\S]){0,5000})<\/h\1>|<a\b([^<>]*)>((?:(?!<a\b|<\/a>)[\s\S]){0,5000})<\/a>|<dd>([^<]*)/gi;
  for (const m of html.matchAll(tokens)) {
    const tag = m[0].slice(0, 3).toLowerCase();
    if (tag === "<dl" || tag === "<ul") {
      folders.push(pending);
      pending = null;
    } else if (tag === "</d" || tag === "</u") {
      folders.pop();
    } else if (m[1]) {
      const name = textOf(m[2]);
      if (m[1] === "1") {
        section = /archive/i.test(name) ? "done" : "later";
      } else {
        pending = ROOT_FOLDERS.has(name.toLowerCase()) ? null : name;
      }
    } else if (m[3] !== undefined) {
      const url = attribute(m[3], "href");
      if (!url || !/^https?:/i.test(url)) continue;
      const path = folders.filter((f): f is string => !!f);
      last = {
        url,
        title: textOf(m[4]) || undefined,
        tags: splitTags(
          [attribute(m[3], "tags"), ...path.slice(1)].filter(Boolean).join(","),
        ),
        folder: path[0],
        status: section,
        addedAt: dateOf(
          attribute(m[3], "add_date") ?? attribute(m[3], "time_added"),
        ),
      };
      links.push(last);
    } else if (m[5] !== undefined && last && !last.note) {
      last.note = decode(m[5]) || undefined;
    }
  }
  return links;
}

/** Rows of a CSV file, with quoted fields that may hold commas and lines. */
function csvRows(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows.filter((r) => r.some((f) => f.trim()));
}

/** Pocket's CSV (title, url, time_added, tags, status) and Raindrop's. */
function parseCsv(text: string): ParsedFile {
  const [header = [], ...rows] = csvRows(text.replace(/^﻿/, ""));
  const names = header.map((h) => h.trim().toLowerCase());
  const col = (row: string[], ...keys: string[]) => {
    for (const key of keys) {
      const i = names.indexOf(key);
      if (i >= 0 && row[i]?.trim()) return row[i].trim();
    }
    return undefined;
  };
  const raindrop = names.includes("folder") || names.includes("excerpt");
  const links = rows.flatMap((row): ImportedLink[] => {
    const url = col(row, "url", "link", "href");
    if (!url || !/^https?:/i.test(url)) return [];
    const status = col(row, "status")?.toLowerCase();
    const folder = col(row, "folder", "collection");
    return [
      {
        url,
        title: col(row, "title", "name"),
        note: col(row, "note", "notes"),
        // Pocket separates tags with "|", Raindrop with ",".
        tags: splitTags(col(row, "tags")),
        folder:
          folder && !ROOT_FOLDERS.has(folder.toLowerCase())
            ? folder.split("/")[0].trim()
            : undefined,
        status:
          col(row, "favorite") === "true"
            ? "kept"
            : status === "archive" || status === "archived"
              ? "done"
              : "later",
        addedAt: dateOf(col(row, "time_added", "created", "created_at")),
      },
    ];
  });
  return { source: raindrop ? "Raindrop" : "Pocket", links };
}

type JsonBookmark = {
  url?: string;
  title?: string | null;
  note?: string | null;
  tags?: (string | { name?: string })[];
  archived?: boolean;
  favourited?: boolean;
  createdAt?: string | number;
  content?: { type?: string; url?: string; title?: string | null };
};

/** Karakeep's JSON export, or any list of objects with a url. */
function parseJson(text: string): ParsedFile | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const karakeep = !!data && typeof data === "object" && "bookmarks" in data;
  const list = karakeep ? (data as { bookmarks: unknown }).bookmarks : data;
  if (!Array.isArray(list)) return null;
  const links = (list as JsonBookmark[]).flatMap((b): ImportedLink[] => {
    const url = b?.content?.url ?? b?.url;
    if (typeof url !== "string" || !/^https?:/i.test(url)) return [];
    const tags = (b.tags ?? [])
      .map((t) => (typeof t === "string" ? t : t?.name))
      .filter((t): t is string => typeof t === "string");
    return [
      {
        url,
        title: (b.title ?? b.content?.title) || undefined,
        note: b.note || undefined,
        tags: splitTags(tags.join(",")),
        status: b.favourited ? "kept" : b.archived ? "done" : "later",
        addedAt: dateOf(b.createdAt),
      },
    ];
  });
  return { source: karakeep ? "Karakeep" : "JSON", links };
}

/** Reads an exported file by its content. Returns null if it isn't one we know. */
export function parseImportFile(text: string): ParsedFile | null {
  const start = text.trimStart().slice(0, 200).toLowerCase();
  if (start.startsWith("{") || start.startsWith("[")) return parseJson(text);
  if (start.includes("<!doctype netscape") || /<a\s[^<>]*href/i.test(text)) {
    const pocket = /time_added=/i.test(text) && !/add_date=/i.test(text);
    return {
      source: pocket ? "Pocket" : "bookmarks",
      links: parseBookmarks(text),
    };
  }
  if (/^[^\n]*\burl\b/i.test(start)) return parseCsv(text);
  return null;
}
