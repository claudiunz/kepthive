import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { saveLink, saveNote } from "@/lib/drafts";
import { MAX_NOTE } from "@/lib/notes";
import { activeProjects } from "@/lib/projects";
import { slugify, UserError } from "@/lib/utils";
import { version } from "../../../package.json";

// An MCP server for AI assistants, e.g. Muse. It only saves: nothing here may
// read, change or delete what's in the library, as keys that can only save are
// accepted.

const text = (message: string, isError = false) => ({
  content: [{ type: "text" as const, text: message }],
  isError,
});

/** Runs a tool. Only messages meant for people reach the assistant. */
async function answer(run: () => Promise<string>) {
  try {
    return text(await run());
  } catch (error) {
    if (error instanceof UserError) return text(error.message, true);
    console.error(error);
    return text("Something went wrong in Kepthive. Try again later.", true);
  }
}

const projectField = z
  .string()
  .max(80)
  .optional()
  .describe(
    "The name of one of their projects, from list_projects. Leave it out to put it in their Drafts (once called the Inbox), to sort later.",
  );

/** The project an assistant named, if there is one. */
async function projectNamed(userId: string, name?: string) {
  if (!name?.trim()) return;
  return (await activeProjects(userId)).find(
    (p) =>
      p.name.toLowerCase() === name.trim().toLowerCase() ||
      p.slug === slugify(name),
  );
}

const inDrafts = (name?: string) =>
  name?.trim()
    ? `There's no project called "${name}", so it's in Drafts.`
    : "Saved to Drafts.";

/** The server for one signed-in person's request. */
export function mcpServer(userId: string) {
  const server = new McpServer({ name: "kepthive", version });

  server.registerTool(
    "list_projects",
    {
      title: "List projects",
      description:
        "The names of the person's Kepthive projects, to choose where to save a link or note.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () =>
      answer(async () => {
        const projects = await activeProjects(userId);
        return projects.length
          ? projects.map((p) => `- ${p.name}`).join("\n")
          : "No projects yet. Links and notes go to Drafts.";
      }),
  );

  server.registerTool(
    "save_link",
    {
      title: "Save a link",
      description:
        "Saves a link to the person's Kepthive, with what it's about: a Facebook reel or post, an article, a tool, anything on the web. Kepthive often can't open social posts itself, so describe what you saw. If there's no link to save, use save_note.",
      inputSchema: z.object({
        url: z.string().max(2000).describe("The link to save, just one"),
        about: z
          .string()
          .trim()
          .min(1)
          .max(2000)
          .describe(
            "What the content says or shows: the key points, any steps, and the names and web addresses of tools, products or places in it. Only what you actually saw. Leave out anything private about the person.",
          ),
        title: z.string().max(300).optional().describe("A short title"),
        project: projectField,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    ({ project: name, ...link }) =>
      answer(async () => {
        const project = await projectNamed(userId, name);
        if (!project) {
          await saveLink(userId, link, null);
          return name?.trim()
            ? `${inDrafts(name)} To file it, save it again with a name from list_projects.`
            : inDrafts();
        }
        const saved = await saveLink(userId, link, project.id);
        return saved
          ? `Saved "${saved.title}" to ${project.name}.`
          : `Saved to ${project.name}.`;
      }),
  );

  server.registerTool(
    "save_note",
    {
      title: "Save a note",
      description:
        "Saves a note to the person's Kepthive when there's no link to save, e.g. what was discussed in a reel. With a link, use save_link instead. Each call adds a new note, so don't repeat one that worked.",
      inputSchema: z.object({
        text: z
          .string()
          .trim()
          .min(1)
          .max(MAX_NOTE)
          .describe(
            "The whole note, as plain text with line breaks: the key points, any steps, and the names of tools, products or places. Only what you actually saw or were told.",
          ),
        title: z.string().trim().max(300).optional().describe("A short title"),
        project: projectField,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    ({ project: name, ...note }) =>
      answer(async () => {
        const project = await projectNamed(userId, name);
        await saveNote(userId, note, project?.id ?? null);
        return project ? `Saved to ${project.name}.` : inDrafts(name);
      }),
  );

  return server;
}
