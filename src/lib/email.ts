// Emails go out through Cloudflare Email Service, or Resend
// (https://resend.com), whichever is set up. Both are called over HTTPS, so they
// work wherever Kepthive runs, and Cloudflare's domain can be in another account
// than the worker. Off unless one of them and EMAIL_FROM are set, so a
// self-hosted instance needs nothing.

const NAME = "Kepthive";
const TIMEOUT_MS = 10_000;

/** Where emails go, or null when it isn't set up. */
function service() {
  const {
    EMAIL_FROM: address,
    CLOUDFLARE_EMAIL_ACCOUNT_ID: account,
    CLOUDFLARE_EMAIL_TOKEN: token,
    RESEND_API_KEY: resendKey,
  } = process.env;
  if (!address) return null;
  if (account && token) {
    return {
      url: `https://api.cloudflare.com/client/v4/accounts/${account}/email/sending/send`,
      key: token,
      from: { address, name: NAME },
    };
  }
  if (resendKey) {
    return {
      url: "https://api.resend.com/emails",
      key: resendKey,
      from: `${NAME} <${address}>`,
    };
  }
  return null;
}

/** Whether this instance can send emails. */
export const canEmail = () => service() !== null;

/** Sends a plain text email, or throws with the reason it wasn't accepted. */
export async function sendEmail(email: {
  to: string;
  subject: string;
  text: string;
}) {
  const via = service();
  if (!via) throw new Error("Sending emails isn't set up");
  const response = await fetch(via.url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${via.key}`,
      "content-type": "application/json",
      // Resend refuses requests without one, and Workers don't add it.
      "user-agent": "kepthive",
    },
    body: JSON.stringify({ from: via.from, ...email }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(
      `Email not accepted: ${response.status} ${await response.text()}`,
    );
  }
}
