import { expect, test } from "vitest";
import { appName, appPlace } from "./apps";

test("a name can't hide or reorder what's next to it", () => {
  expect(appName("Chat\u202EGPT\n\n\u200B from  OpenAI")).toBe(
    "Chat GPT from OpenAI",
  );
  expect(appName("x".repeat(500))).toHaveLength(60);
  for (const empty of [null, "", " \u200B "])
    expect(appName(empty)).toBe("An app without a name");
});

test.each([
  ["https://chatgpt.com/callback", "web", "chatgpt.com"],
  ["https://chatgpt.com.evil.example/", "web", "chatgpt.com.evil.example"],
  // A look-alike letter shows as what it is.
  ["https://chаtgpt.com/", "web", "xn--chtgpt-4nf.com"],
  ["https://localhost.evil.example/", "web", "localhost.evil.example"],
  ["http://127.0.0.1:3118/callback", "computer", "an app on your computer"],
  ["http://[::1]/callback", "computer", "an app on your computer"],
  ["cursor://sign-in/done", "device", "an app on your device (cursor:)"],
])("%s is shown as where it is", (address, on, label) => {
  expect(appPlace(address)).toEqual({ on, label });
});
