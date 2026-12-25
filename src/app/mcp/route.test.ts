import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, test } from "vitest";
import { GET as downloadLibrary } from "@/app/api/library/route";
import { db } from "@/db";
import {
  category,
  extraction,
  item,
  type KeyAccess,
  note,
  project,
  save,
  user,
} from "@/db/schema";
import { createApiKey, listApiKeys, setReadsNotes } from "@/lib/api-keys";
import { POST } from "./route";

// Who can read what through an assistant's key. Ana's library has a save with a
// note, one without, and a note without a link. Ben has an account of his own.

// Each word is only in the place it names, so finding it means that was read.
const SAVE_NOTE = "zebra";
const SUMMARY_WITH_NOTE = "walrus";
const LINKLESS_NOTE = "ostrich";
const SUMMARY_ALONE = "elephant";
const PRIVATE = [SAVE_NOTE, SUMMARY_WITH_NOTE, LINKLESS_NOTE];

let notedId: string;
let plainId: string;
let noteId: string;

const keyFor = (userId: string, access: KeyAccess) =>
  createApiKey(userId, access, access);

const withKey = (key: string) => ({ authorization: `Bearer ${key}` });

/** Sends one MCP request, as an assistant would. */
async function send(key: string, method: string, params: object) {
  const response = await POST(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...withKey(key),
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const body = await response.text();
  return JSON.parse(body.match(/^data: *(\{.*)$/m)?.[1] ?? body);
}

async function call(key: string, name: string, args: object): Promise<string> {
  const { result } = await send(key, "tools/call", { name, arguments: args });
  return result.content[0].text;
}

async function toolNames(key: string) {
  const { result } = await send(key, "tools/list", {});
  return result.tools.map((tool: { name: string }) => tool.name).sort();
}

/** Everything the reading tools say about Ana's library. */
async function readEverything(key: string) {
  const answers = await Promise.all([
    call(key, "open_project", { project: "Candles" }),
    ...[notedId, plainId, noteId].map((id) => call(key, "open_save", { id })),
    ...PRIVATE.map((query) => call(key, "search_library", { query })),
  ]);
  // Search repeats the question when it finds nothing.
  return answers.join("\n").replace(/^Nothing saved matches .*$/gm, "");
}

beforeAll(async () => {
  await db.insert(user).values(
    ["ana", "ben"].map((id) => ({
      id,
      name: id,
      username: id,
      email: `${id}@example.com`,
    })),
  );
  const [{ id: categoryId }] = await db
    .select({ id: category.id })
    .from(category)
    .where(eq(category.slug, "other"));
  const [{ id: projectId }] = await db
    .insert(project)
    .values({
      userId: "ana",
      name: "Candles",
      slug: "candles",
      instructions: "Always mention the price.",
    })
    .returning();

  const addSave = async (name: string, summary: string, note?: string) => {
    const [{ id: itemId }] = await db
      .insert(item)
      .values({
        url: `https://example.com/${name}`,
        domain: "example.com",
        type: "article",
        title: `The ${name} guide`,
        summary: "What anyone can see.",
        categoryId,
      })
      .returning();
    const [{ id }] = await db
      .insert(save)
      .values({ userId: "ana", itemId, projectId, note })
      .returning();
    await db
      .insert(extraction)
      .values({ saveId: id, kind: "summary", content: summary, extractor: "" });
    return id;
  };
  notedId = await addSave("noted", SUMMARY_WITH_NOTE, SAVE_NOTE);
  plainId = await addSave("plain", SUMMARY_ALONE);
  const [linkless] = await db
    .insert(note)
    .values({ userId: "ana", projectId, title: "Plan", body: LINKLESS_NOTE })
    .returning();
  noteId = linkless.id;
});

describe("a key that can save and read", () => {
  test("reads saves and a project's instructions", async () => {
    const key = await keyFor("ana", "read");
    expect(await call(key, "search_library", { query: "guides" })).toContain(
      "https://example.com/plain",
    );
    expect(await call(key, "open_save", { id: plainId })).toContain(
      SUMMARY_ALONE,
    );
    expect(await call(key, "open_project", { project: "Candles" })).toContain(
      "Always mention the price.",
    );
  });

  test("gets nothing from notes, or from a summary written with one", async () => {
    const everything = await readEverything(await keyFor("ana", "read"));
    expect(everything).toContain("The noted guide");
    for (const word of PRIVATE) expect(everything).not.toContain(word);
  });

  test("can't be told by a search that a note has a word", async () => {
    const key = await keyFor("ana", "read");
    for (const query of PRIVATE) {
      expect(await call(key, "search_library", { query })).toContain(
        `Nothing saved matches "${query}"`,
      );
    }
  });

  test("reads notes while that's turned on, and not after", async () => {
    const key = await keyFor("ana", "read");
    const [{ id }] = await listApiKeys("ana");

    await setReadsNotes("ana", id, true);
    const everything = await readEverything(key);
    for (const word of PRIVATE) expect(everything).toContain(word);

    await setReadsNotes("ana", id, false);
    expect(await readEverything(key)).not.toContain(SAVE_NOTE);
  });
});

describe("other keys", () => {
  test("one that can only save gets no tool that reads", async () => {
    const key = await keyFor("ana", "save");
    expect(await toolNames(key)).toEqual([
      "list_projects",
      "save_link",
      "save_note",
    ]);
    const { error } = await send(key, "tools/call", {
      name: "open_save",
      arguments: { id: plainId },
    });
    expect(error.message).toContain("not found");
  });

  test("one with full access doesn't get notes here either", async () => {
    const everything = await readEverything(await keyFor("ana", "full"));
    for (const word of PRIVATE) expect(everything).not.toContain(word);
  });

  test("someone else's never reads your library", async () => {
    const key = await keyFor("ben", "read_notes");
    const everything = await readEverything(key);
    expect(everything).not.toContain("guide");
    for (const word of PRIVATE) expect(everything).not.toContain(word);
  });

  test("turning notes on can't widen a key that only saves, or someone else's", async () => {
    await keyFor("ana", "save");
    const [saving] = await listApiKeys("ana");
    await setReadsNotes("ana", saving.id, true);

    await keyFor("ana", "read");
    const [reading] = await listApiKeys("ana");
    await setReadsNotes("ben", reading.id, true);

    const access = new Map(
      (await listApiKeys("ana")).map((key) => [key.id, key.access]),
    );
    expect(access.get(saving.id)).toBe("save");
    expect(access.get(reading.id)).toBe("read");
  });

  test("no key, or an unknown one, is refused", async () => {
    for (const headers of [{}, withKey("kh_unknown")]) {
      const request = new Request("http://localhost/mcp", {
        method: "POST",
        headers,
      });
      expect((await POST(request)).status).toBe(401);
    }
  });
});

test("the API takes only keys with full access", async () => {
  const statusWith = async (access: KeyAccess) => {
    const headers = withKey(await keyFor("ana", access));
    const request = new Request("http://localhost/api/library", { headers });
    return (await downloadLibrary(request)).status;
  };
  expect(await statusWith("save")).toBe(401);
  expect(await statusWith("read")).toBe(401);
  expect(await statusWith("read_notes")).toBe(401);
  expect(await statusWith("full")).toBe(200);
});
