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
export function localPath(value: unknown, fallback = "/library") {
  if (typeof value !== "string" || !value.startsWith("/")) return fallback;
  // "//evil.com" and "/\evil.com" are other sites to a browser.
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}

/** "AI, Video editing , ai" -> ["ai", "video editing"] */
export function parseTags(input: unknown) {
  if (typeof input !== "string") return [];
  const tags = input.split(",").map((t) => t.trim().toLowerCase());
  return [...new Set(tags.filter(Boolean))].slice(0, 10);
}

/** "Thesis & research" -> "thesis-and-research" */
export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
