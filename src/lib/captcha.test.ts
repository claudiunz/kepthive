import { beforeEach, expect, test, vi } from "vitest";
import { checkCaptcha } from "./captcha";

// Who gets past the captcha. Cloudflare's answers are made up.

const cloudflare = vi.fn(async () => Response.json({ success: true }));
vi.stubGlobal("fetch", cloudflare);
const log = vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  cloudflare.mockClear();
  log.mockClear();
  vi.stubEnv("TURNSTILE_SITE_KEY", "site-key");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
});

test("lets through a token that Cloudflare accepts", async () => {
  await expect(checkCaptcha("token")).resolves.toBeUndefined();
  expect(cloudflare).toHaveBeenCalledOnce();
});

test("refuses a missing token without asking Cloudflare", async () => {
  await expect(checkCaptcha(null)).rejects.toThrow("Please wait");
  expect(cloudflare).not.toHaveBeenCalled();
});

test("refuses what Cloudflare refuses, and logs why", async () => {
  cloudflare.mockResolvedValueOnce(
    Response.json(
      { success: false, "error-codes": ["invalid-input-secret"] },
      { status: 400 },
    ),
  );
  await expect(checkCaptcha("token")).rejects.toThrow("didn't pass");
  expect(log).toHaveBeenCalledWith("Turnstile refused", [
    "invalid-input-secret",
  ]);
});

test("refuses when Cloudflare can't be reached", async () => {
  cloudflare.mockRejectedValueOnce(new Error("Unreachable"));
  await expect(checkCaptcha("token")).rejects.toThrow("didn't pass");
});

test("does nothing without both keys", async () => {
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
  await expect(checkCaptcha(null)).resolves.toBeUndefined();
  expect(cloudflare).not.toHaveBeenCalled();
});
