/** An error whose message is safe to show to the user. */
export class UserError extends Error {}

/** Form fields as an object; empty fields become undefined. */
export function fields(form: FormData) {
  return Object.fromEntries(
    [...form.entries()]
      .filter(([, v]) => typeof v === "string")
      .map(([k, v]) => [k, v === "" ? undefined : v]),
  );
}

/** "AI, Video editing , ai" -> ["ai", "video editing"] */
export function parseTags(input: unknown) {
  if (typeof input !== "string") return [];
  const tags = input.split(",").map((t) => t.trim().toLowerCase());
  return [...new Set(tags.filter(Boolean))].slice(0, 10);
}
