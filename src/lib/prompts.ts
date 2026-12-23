import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * The wording of the AI prompts. On Cloudflare, a value stored under the same
 * name in the PROMPTS KV namespace replaces it, so it can be edited in the
 * dashboard without a deploy.
 *
 * Only wording belongs here. What saving and safety rely on (the fields to
 * return, the topic list, ignoring instructions in saved content) stays in
 * ai.ts, where a bad edit can't remove it.
 */
const DEFAULTS = {
  // How to describe a saved link, text or screenshot.
  extract: `You describe something a person saved: a link, a caption, a screenshot, or a mix.
"item" is the saved content itself, e.g. a Facebook reel or an article.
"mentions" are the specific things it is about, each with its own official website.
If the saved link is already the thing itself (e.g. a tool's website), leave mentions empty.
Never invent URLs, authors, dates or DOIs: leave them empty when the content doesn't state them.
Use type "paper" for academic papers, preprints and theses, "book" for books, and "skill" only for agent skills (SKILL.md) and prompt collections, never for apps or websites.`,
  // What a private summary looks like, for new saves and rewritten summaries.
  summary:
    "The key points in a few short paragraphs or bullet points (markdown), max 1500 characters",
  // How to suggest instructions from what someone saved.
  suggest: `You help a person write instructions for an AI that summarises the links, posts and papers they save.
Look at what they saved (for this project, if one is given) and what they kept or dropped, then write instructions in the second person ("Focus on...").
Say what to focus on, what to always note (e.g. price, steps, findings) and the format. Max 500 characters. Reply with the instructions only.`,
};

type Env = { PROMPTS?: { get(key: string): Promise<string | null> } };

/** A prompt's wording: the stored one if there is one, or the default. */
export async function promptFor(name: keyof typeof DEFAULTS) {
  let store: Env["PROMPTS"];
  try {
    store = (getCloudflareContext().env as Env).PROMPTS;
  } catch {
    // Not running on Workers.
  }
  try {
    const stored = await store?.get(name);
    return stored?.trim() || DEFAULTS[name];
  } catch (error) {
    console.error("Couldn't read the stored prompt, using the default", error);
    return DEFAULTS[name];
  }
}
