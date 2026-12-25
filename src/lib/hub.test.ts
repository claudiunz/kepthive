import { afterEach, expect, test, vi } from "vitest";
import { isLocal } from "./hub";

afterEach(() => vi.unstubAllEnvs());

test.each([
  ["http://localhost:3000", true],
  ["http://127.0.0.1:3000", true],
  ["http://[::1]:3000", true],
  ["https://kepthive.app", false],
  ["https://library.example.com", false],
  ["https://localhost.example.com", false],
  ["", false],
])("%s is on your own computer: %s", (url, local) => {
  vi.stubEnv("BETTER_AUTH_URL", url);
  expect(isLocal()).toBe(local);
});
