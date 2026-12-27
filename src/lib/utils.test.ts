import { expect, test } from "vitest";
import { localPath } from "./utils";

test.each(["/honey", "/save?url=https%3A%2F%2Fa.com&text=a%20b", "/c/a#b"])(
  "signing in goes on to %s",
  (path) => expect(localPath(path)).toBe(path),
);

test.each([
  "https://evil.example",
  "//evil.example",
  "/\\evil.example",
  "/\t/evil.example",
  "/\n\\evil.example",
  "/.//evil.example",
  "/a/..//evil.example",
  "\t//evil.example",
  "javascript:alert(1)",
  "",
  undefined,
])("signing in never goes on to another site: %j", (value) => {
  const to = new URL(localPath(value), "https://kepthive.app");
  expect(to.origin).toBe("https://kepthive.app");
  // Also after the browser reads it once more.
  expect(localPath(localPath(value))).toBe("/honey");
});
