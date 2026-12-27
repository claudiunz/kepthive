import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { db } from "@/db";
import { user } from "@/db/schema";
import type { Related } from "@/lib/related";

// Visitors see Follow and Save too, but theirs only open sign-up.

vi.mock("next/navigation", () => ({ usePathname: () => "/hive/ana" }));
vi.mock("@/app/actions", () => ({ followAction: () => {} }));

const { FollowButton } = await import("./follow-button");
const { FindsList } = await import("./community-finds");

const SIGN_UP = 'href="/sign-in?mode=sign-up&amp;next=%2Fhive%2Fana"';

const [ana, bob] = await db
  .insert(user)
  .values(
    ["ana", "bob"].map((name) => ({
      id: name,
      name,
      username: name,
      email: `${name}@example.com`,
    })),
  )
  .returning();

const followAna = async (viewerId?: string) =>
  renderToStaticMarkup(
    await FollowButton({ type: "user", id: ana.id, viewerId }),
  );

test("a visitor's Follow opens sign-up, and comes back to the page", async () => {
  const html = await followAna();
  expect(html).toContain(SIGN_UP);
  expect(html).not.toContain("<form");
});

test("someone signed in follows right away, but never themselves", async () => {
  const html = await followAna(bob.id);
  expect(html).toContain("<form");
  expect(html).not.toContain("/sign-in");
  expect(await followAna(ana.id)).toBe('<p class="muted">0 followers</p>');
});

test("a visitor's Save on a find opens sign-up", () => {
  const find: Related = {
    url: "https://a.example/",
    title: "A",
    summary: "",
    type: "other",
    imageUrl: null,
    domain: "a.example",
    topics: [],
    people: 1,
    reason: "kept",
  };
  const list = (signedIn: boolean) =>
    renderToStaticMarkup(<FindsList items={[find]} signedIn={signedIn} />);
  expect(list(false)).toContain(SIGN_UP);
  expect(list(false)).not.toContain("<form");
  expect(list(true)).toContain("<form");
  expect(list(true)).not.toContain("/sign-in");
});
