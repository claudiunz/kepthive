import { beforeEach, expect, test, vi } from "vitest";
import { canEmail, sendEmail } from "./email";

// Which service an email goes through. Neither is really called.

const request = vi.fn(async (_url: string, _request: RequestInit) =>
  Response.json({}),
);
vi.stubGlobal("fetch", request);

const EMAIL = { to: "ana@example.com", subject: "Hello", text: "Hi Ana" };

const useCloudflare = () => {
  vi.stubEnv("CLOUDFLARE_EMAIL_ACCOUNT_ID", "account");
  vi.stubEnv("CLOUDFLARE_EMAIL_TOKEN", "cloudflare-token");
};
const useResend = () => vi.stubEnv("RESEND_API_KEY", "resend-key");

/** The one request made: where to, with which key, and what it says. */
function sent() {
  expect(request).toHaveBeenCalledOnce();
  const [url, { headers, body }] = request.mock.calls[0];
  const key = new Headers(headers).get("authorization");
  return { url, key, body: JSON.parse(String(body)) };
}

beforeEach(() => {
  request.mockClear();
  vi.stubEnv("EMAIL_FROM", "noreply@example.com");
  vi.stubEnv("CLOUDFLARE_EMAIL_ACCOUNT_ID", "");
  vi.stubEnv("CLOUDFLARE_EMAIL_TOKEN", "");
  vi.stubEnv("RESEND_API_KEY", "");
});

test("sends through Cloudflare, even with a Resend key", async () => {
  useCloudflare();
  useResend();
  await sendEmail(EMAIL);
  expect(sent()).toEqual({
    url: "https://api.cloudflare.com/client/v4/accounts/account/email/sending/send",
    key: "Bearer cloudflare-token",
    body: {
      from: { address: "noreply@example.com", name: "Kepthive" },
      ...EMAIL,
    },
  });
});

test("sends through Resend", async () => {
  useResend();
  await sendEmail(EMAIL);
  expect(sent()).toEqual({
    url: "https://api.resend.com/emails",
    key: "Bearer resend-key",
    body: { from: "Kepthive <noreply@example.com>", ...EMAIL },
  });
});

test("says why an email wasn't accepted", async () => {
  useCloudflare();
  request.mockResolvedValueOnce(
    new Response("No such domain", { status: 403 }),
  );
  await expect(sendEmail(EMAIL)).rejects.toThrow("403 No such domain");
});

test("nothing is sent until it's all set up", async () => {
  expect(canEmail()).toBe(false);
  vi.stubEnv("CLOUDFLARE_EMAIL_TOKEN", "cloudflare-token");
  expect(canEmail()).toBe(false);
  useCloudflare();
  expect(canEmail()).toBe(true);
  vi.stubEnv("EMAIL_FROM", "");
  expect(canEmail()).toBe(false);
  await expect(sendEmail(EMAIL)).rejects.toThrow("isn't set up");
  expect(request).not.toHaveBeenCalled();
});
