import { expect, test, vi } from "vitest";
import { legalPages } from "./legal";

test("has no pages until they're set", () => {
  vi.stubEnv("TERMS_URL", undefined);
  vi.stubEnv("PRIVACY_URL", "");
  expect(legalPages()).toEqual({ terms: null, privacy: null });
});

test("links to each page that's set", () => {
  vi.stubEnv("TERMS_URL", "https://example.com/terms/");
  vi.stubEnv("PRIVACY_URL", "");
  expect(legalPages()).toEqual({
    terms: "https://example.com/terms/",
    privacy: null,
  });
});

test("ignores what isn't a web address", () => {
  vi.stubEnv("TERMS_URL", "example.com/terms");
  vi.stubEnv("PRIVACY_URL", "javascript:alert(1)");
  expect(legalPages()).toEqual({ terms: null, privacy: null });
});
