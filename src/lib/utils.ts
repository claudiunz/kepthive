/** An error whose message is safe to show to the user. */
export class UserError extends Error {
  // The HTTP status an API answers with.
  status = 400;
}

/** Form fields as an object; empty fields become undefined. */
/** Every non-empty value of a repeated field, in order. */
export const formList = (form: FormData, name: string) =>
  form
    .getAll(name)
    .filter((v): v is string => typeof v === "string" && v !== "");

export function fields(form: FormData) {
  return Object.fromEntries(
    [...form.entries()]
      .filter(([, v]) => typeof v === "string")
      .map(([k, v]) => [k, v === "" ? undefined : v]),
  );
}

/**
 * Where to go after signing in: a path on this site, never another site, so a
 * link can't use sign-in to send people elsewhere.
 */
export function localPath(value: unknown) {
  const site = "https://this.site";
  if (typeof value !== "string" || !URL.canParse(value, site)) return "/honey";
  // Read as a browser would: to it, "//evil.com", "/\\evil.com" and a tab
  // between the slashes are all another site.
  const { origin, pathname, search, hash } = new URL(value, site);
  if (!value.startsWith("/") || origin !== site || pathname.startsWith("//"))
    return "/honey";
  return pathname + search + hash;
}

export const MAX_TAGS = 10;

/** "AI, Video editing , ai" -> ["ai", "video editing"] */
export function parseTags(input: unknown) {
  if (typeof input !== "string") return [];
  const tags = input.split(",").map((t) => t.trim().toLowerCase());
  return [...new Set(tags.filter(Boolean))].slice(0, MAX_TAGS);
}

const MAX_SUGGESTED = 6;

/** The tags to offer for what's typed: those that start with it come first. */
export function suggestTags(all: string[], chosen: string[], typed: string) {
  const text = typed.trim().toLowerCase();
  const found = all.filter((t) => t.includes(text) && !chosen.includes(t));
  return [
    ...found.filter((t) => t.startsWith(text)),
    ...found.filter((t) => !t.startsWith(text)),
  ].slice(0, MAX_SUGGESTED);
}

/** "Thesis & research" -> "thesis-and-research" */
export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
