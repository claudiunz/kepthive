import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import { user } from "@/db/schema";

// The names others see, set through Better Auth's own API rather than our forms.

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ set: () => {} }),
}));
vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-only-for-this-test-0123456789");

const { auth } = await import("./auth");

const signUp = (name: string, username: string) =>
  auth.api.signUpEmail({
    body: { name, username, email: "a@example.com", password: "a-password" },
    returnHeaders: true,
  });

async function signedUp() {
  const { headers } = await signUp("Ana", "ana");
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return new Headers({ cookie });
}

const stored = async () => (await db.select().from(user))[0];

beforeEach(async () => {
  await db.delete(user);
});

test("a name is one short line", async () => {
  await signUp("  Ana\n\u202eMaria ", "ana");
  expect((await stored()).name).toBe("Ana Maria");
});

test.each(["", " \u200f\n", "x".repeat(81)])(
  "not every name will do (%#)",
  async (name) => {
    await expect(signUp(name, "ana")).rejects.toThrow(/name/);
    const headers = await signedUp();
    await expect(
      auth.api.updateUser({ body: { name }, headers }),
    ).rejects.toThrow(/name/);
    expect((await stored()).name).toBe("Ana");
  },
);

test.each(["admin", "Kepthive", "support_", "k.e.p.t.h.i.v.e"])(
  "nobody can call themselves %s",
  async (username) => {
    await expect(signUp("Ana", username)).rejects.toThrow(/taken/);
    const headers = await signedUp();
    await expect(
      auth.api.updateUser({ body: { username }, headers }),
    ).rejects.toThrow(/taken/);
  },
);

test("whoever has such a username keeps it, and an admin can take one", async () => {
  const headers = await signedUp();
  await db.update(user).set({ username: "support" });
  await auth.api.updateUser({
    body: { name: "Ana B", username: "support" },
    headers,
  });
  expect(await stored()).toMatchObject({ name: "Ana B", username: "support" });

  await db.update(user).set({ role: "admin" }).where(eq(user.name, "Ana B"));
  await auth.api.updateUser({ body: { username: "kepthive" }, headers });
  expect((await stored()).username).toBe("kepthive");
});
