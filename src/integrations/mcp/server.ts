import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { saveLink } from "@/lib/inbox";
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

/** The server for one signed-in person's request. */
export function mcpServer(userId: string) {
  const server = new McpServer({ name: "kepthive", version });

  server.registerTool(
    "list_projects",
    {
      title: "List projects",
      description:
        "The names of the person's Kepthive projects, to choose where to save a link.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () =>
      answer(async () => {
        const projects = await activeProjects(userId);
        return projects.length
          ? projects.map((p) => `- ${p.name}`).join("\n")
          : "No projects yet. Links go to the Inbox.";
      }),
  );

  server.registerTool(
    "save_link",
    {
      title: "Save a link",
      description:
        "Saves a link to the person's Kepthive, with what it's about: a Facebook reel or post, an article, a tool, anything on the web. Kepthive often can't open social posts itself, so describe what you saw.",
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
        project: z
          .string()
          .max(80)
          .optional()
          .describe(
            "The name of one of their projects, from list_projects. Leave it out to put the link in their Inbox, to sort later.",
          ),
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
        const project = name?.trim()
          ? (await activeProjects(userId)).find(
              (p) =>
                p.name.toLowerCase() === name.trim().toLowerCase() ||
                p.slug === slugify(name),
            )
          : undefined;
        if (!project) {
          await saveLink(userId, link, null);
          return name?.trim()
            ? `There's no project called "${name}", so it's in the Inbox. To file it, save it again with a name from list_projects.`
            : "Saved to the Inbox.";
        }
        const saved = await saveLink(userId, link, project.id);
        return saved
          ? `Saved "${saved.title}" to ${project.name}.`
          : `Saved to ${project.name}.`;
      }),
  );

  return server;
}
