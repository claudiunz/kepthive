import { UserError } from "./utils";

// Cloudflare Turnstile at sign-up and "Forgot password?", to keep bots from
// making accounts and sending emails. On only when both keys are set
// (TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY), so a self-hosted instance needs
// nothing.

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 10_000;

/** The public key for the widget, or null when the captcha is off. */
export function captchaSiteKey() {
  const site = process.env.TURNSTILE_SITE_KEY;
  return site && process.env.TURNSTILE_SECRET_KEY ? site : null;
}

/** Throws unless the widget's token is valid. Does nothing when it's off. */
export async function checkCaptcha(token: unknown, ip?: string | null) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!captchaSiteKey() || !secret) return;
  if (typeof token !== "string" || !token) {
    throw new UserError("Please wait for the check above the button.");
  }
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", token);
  if (ip) body.set("remoteip", ip);
  let ok = false;
  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer = (await response.json()) as {
      success?: boolean;
      "error-codes"?: string[];
    };
    ok = answer.success === true;
    // "invalid-input-secret" means that TURNSTILE_SECRET_KEY is wrong.
    if (!ok) console.error("Turnstile refused", answer["error-codes"]);
  } catch (error) {
    console.error("Turnstile check failed", error);
  }
  if (!ok) throw new UserError("The check didn't pass. Try again.");
}
