import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { POST } from "@/app/mcp/route";
import { db } from "@/db";
import {
  draft,
  item,
  type KeyAccess,
  note,
  project,
  save,
  siteCheck,
  usage,
  user,
} from "@/db/schema";
import { createApiKey } from "@/lib/api-keys";

// Sorting drafts and saves through an assistant's key: what moves, what stays,
// and who can.

// Describing links happens after the answer, and opens them: not here.
vi.mock("next/server", () => ({ after: vi.fn() }));
// Sites count as dangerous while checks are on, but none is asked about here.
vi.stubGlobal("fetch", () => Promise.reject(new Error("No network in tests")));

const keyFor = (userId: string, access: KeyAccess) =>
  createApiKey(userId, access, access);

async function send(key: string, method: string, params: object) {
  const response = await POST(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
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

const move = (key: string, ids: string[], to = "Video Tools") =>
  call(key, "move_drafts", { ids, project: to });

/** A link in someone's Drafts. */
async function addLink(name: string, about?: string, userId = "ana") {
  const url = `https://${name}.example.com/`;
  const [{ id }] = await db
    .insert(draft)
    .values({ userId, link: url, url, title: `The ${name} tool`, note: about })
    .returning();
  return id;
}

async function addNote(body: string) {
  const [{ id }] = await db
    .insert(draft)
    .values({ userId: "ana", title: "Plan", note: body })
    .returning();
  return id;
}

const draftsOf = async (userId: string) =>
  (await db.select().from(draft).where(eq(draft.userId, userId))).map(
    (d) => d.id,
  );

/** Ana's saves, with where they are. */
const saves = () =>
  db
    .select({ url: item.url, note: save.note, project: project.name })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id))
    .leftJoin(project, eq(save.projectId, project.id))
    .where(eq(save.userId, "ana"));

beforeEach(async () => {
  vi.stubEnv("LIMITS", "off");
  await db.delete(user);
  await db.delete(item);
  await db.delete(siteCheck);
  await db.insert(user).values(
    ["ana", "ben"].map((id) => ({
      id,
      name: id,
      username: id,
      email: `${id}@example.com`,
    })),
  );
  await db.insert(project).values([
    { userId: "ana", name: "Video Tools", slug: "video-tools" },
    { userId: "ana", name: "Audio Tools", slug: "audio-tools" },
    { userId: "ben", name: "Ben's", slug: "ben-s" },
  ]);
});

describe("moving drafts", () => {
  test("files links and notes in the project, with what was written about them", async () => {
    const ids = [
      await addLink("cut", "Free editor"),
      await addNote("Buy a tripod"),
    ];
    const answer = await move(await keyFor("ana", "read_notes"), ids);

    expect(answer).toContain("Moved 2 to Video Tools.");
    expect(answer).toContain("0 drafts are waiting.");
    expect(await draftsOf("ana")).toEqual([]);
    expect(await saves()).toEqual([
      {
        url: "https://cut.example.com/",
        note: "Free editor",
        project: "Video Tools",
      },
    ]);
    expect(await db.select({ body: note.body }).from(note)).toEqual([
      { body: "Buy a tripod" },
    ]);
  });

  test("again adds no copies", async () => {
    const ids = [await addLink("cut"), await addNote("Buy a tripod")];
    const key = await keyFor("ana", "read_notes");
    await move(key, ids);
    const answer = await move(key, ids);

    expect(answer).toContain("Moved 0");
    expect(answer).toContain("2 weren't in Drafts");
    expect(await saves()).toHaveLength(1);
    expect(await db.select().from(note)).toHaveLength(1);
  });

  test("a link that's in the library already moves that save, and keeps its note", async () => {
    const key = await keyFor("ana", "read_notes");
    await move(key, [await addLink("cut", "First")], "Audio Tools");
    await move(key, [await addLink("cut", "Second")]);

    expect(await saves()).toEqual([
      {
        url: "https://cut.example.com/",
        note: "First\n\nSecond",
        project: "Video Tools",
      },
    ]);
  });

  test("to a project that doesn't exist leaves them where they are", async () => {
    const id = await addLink("cut");
    const key = await keyFor("ana", "read");
    for (const name of ["Nope", "Ben's"])
      expect(await move(key, [id], name)).toContain("There's no project");
    expect(await draftsOf("ana")).toEqual([id]);
  });

  test("leaves dangerous links in Drafts, and says so", async () => {
    await db
      .insert(siteCheck)
      .values({ host: "bad.example.com", dangerous: true });
    const [bad, good] = [await addLink("bad"), await addLink("good")];
    const answer = await move(await keyFor("ana", "read"), [bad, good]);

    expect(answer).toContain("Moved 1");
    expect(answer).toContain("Warning: bad.example.com was reported");
    expect(await draftsOf("ana")).toEqual([bad]);
  });

  test("leaves new links over today's limit in Drafts", async () => {
    vi.stubEnv("LIMITS", "on");
    vi.stubEnv("LIMIT_SYNCED_PER_DAY", "1");
    const ids = [await addLink("one"), await addLink("two")];
    const answer = await move(await keyFor("ana", "read"), ids);

    expect(answer).toContain("Moved 1");
    expect(answer).toContain("1 stay in Drafts, over today's limit");
    expect(await draftsOf("ana")).toHaveLength(1);
    expect(await db.select().from(usage)).toHaveLength(1);
  });
});

describe("moving saves", () => {
  const moveSaves = (key: string, ids: string[], to = "Video Tools") =>
    call(key, "move_saves", { ids, project: to });

  /** A save with a note, and a note without a link, in Ana's Audio Tools. */
  async function fileBoth() {
    const drafts = [await addLink("cut", "zebra"), await addNote("ostrich")];
    await move(await keyFor("ana", "read_notes"), drafts, "Audio Tools");
    const [saved] = await db.select({ id: save.id }).from(save);
    const [noted] = await db.select({ id: note.id }).from(note);
    return [saved.id, noted.id];
  }

  const noteProjects = () =>
    db
      .select({ project: project.name })
      .from(note)
      .leftJoin(project, eq(note.projectId, project.id));

  test("changes the project and nothing else", async () => {
    const ids = await fileBoth();
    const [before] = await db.select().from(save);
    const answer = await moveSaves(await keyFor("ana", "read_notes"), ids);

    expect(answer).toBe("Moved 2 to Video Tools.");
    const [after] = await db.select().from(save);
    expect(after).toEqual({
      ...before,
      projectId: after.projectId,
      // Later than the last sync, so other copies get the move too.
      updatedAt: after.updatedAt,
    });
    expect(await saves()).toEqual([
      {
        url: "https://cut.example.com/",
        note: "zebra",
        project: "Video Tools",
      },
    ]);
    expect(await noteProjects()).toEqual([{ project: "Video Tools" }]);
  });

  test("without notes, a key moves saves only", async () => {
    const ids = await fileBoth();
    for (const access of ["read", "full"] as const) {
      const answer = await moveSaves(await keyFor("ana", access), ids);
      expect(answer).toContain("Moved 1 to Video Tools.");
      expect(answer).toContain("1 weren't found");
      expect(answer).not.toMatch(/zebra|ostrich/);
    }
    expect(await noteProjects()).toEqual([{ project: "Audio Tools" }]);
  });

  test("to a project that isn't yours leaves them where they are", async () => {
    const ids = await fileBoth();
    const key = await keyFor("ana", "read_notes");
    expect(await moveSaves(key, ids, "Ben's")).toContain("There's no project");
    expect((await saves())[0].project).toBe("Audio Tools");
  });

  test("nobody moves someone else's", async () => {
    const ids = await fileBoth();
    const key = await keyFor("ben", "read_notes");
    expect(await moveSaves(key, ids, "Ben's")).toContain("Moved 0");
    expect((await saves())[0].project).toBe("Audio Tools");
    expect(await noteProjects()).toEqual([{ project: "Audio Tools" }]);
  });
});

test("listing goes through every draft once, also while they're being moved", async () => {
  for (let i = 0; i < 120; i++) await addLink(`tool${i}`);
  const key = await keyFor("ana", "read");
  const idsIn = (answer: string) =>
    [...answer.matchAll(/^ {2}id: (.+)$/gm)].map((m) => m[1]);

  const first = await call(key, "list_drafts", {});
  expect(first).toContain("120 drafts are waiting.");
  const ids = idsIn(first);
  expect(ids).toHaveLength(100);
  await move(key, ids);
  const rest = idsIn(await call(key, "list_drafts", { after: ids.at(-1) }));
  expect(new Set([...ids, ...rest]).size).toBe(120);
});

describe("who can", () => {
  test("a key that can only save gets none of these tools", async () => {
    const { result } = await send(
      await keyFor("ana", "save"),
      "tools/list",
      {},
    );
    const names = result.tools.map((tool: { name: string }) => tool.name);
    expect(names).not.toContain("list_drafts");
    expect(names).not.toContain("move_drafts");
    expect(names).not.toContain("move_saves");
  });

  test("without notes, a key sees and moves links only", async () => {
    await db
      .insert(siteCheck)
      .values({ host: "bad.example.com", dangerous: true });
    const link = await addLink("cut", "zebra");
    const bad = await addLink("bad", "zebra");
    const kept = await addNote("ostrich");
    for (const access of ["read", "full"] as const) {
      const key = await keyFor("ana", access);
      const answers = [
        await call(key, "list_drafts", {}),
        await move(key, [bad, kept]),
      ].join("\n");
      expect(answers).toContain("2 drafts are waiting.");
      expect(answers).not.toMatch(/zebra|ostrich|Plan/);
    }
    expect(await draftsOf("ana")).toEqual(
      expect.arrayContaining([link, bad, kept]),
    );
  });

  test("with notes, a key sees them", async () => {
    await addLink("cut", "zebra");
    await addNote("ostrich");
    const key = await keyFor("ana", "read_notes");
    const answer = await call(key, "list_drafts", {});
    expect(answer).toContain("zebra");
    expect(answer).toContain("ostrich");
  });

  test("nobody sees or moves someone else's drafts", async () => {
    const id = await addLink("cut");
    const key = await keyFor("ben", "read_notes");
    expect(await call(key, "list_drafts", {})).toContain(
      "0 drafts are waiting.",
    );
    expect(await move(key, [id], "Ben's")).toContain("Moved 0");
    expect(await draftsOf("ana")).toEqual([id]);
    expect(await db.select().from(save).where(eq(save.userId, "ben"))).toEqual(
      [],
    );
  });
});
