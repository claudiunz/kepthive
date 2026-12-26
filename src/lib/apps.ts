// What to call an app that connects. Its name is whatever it says, so it's shown
// with the place it really is, which it can't make up.

const MAX_NAME = 60;

/** An app's name on one line, without characters that hide or reorder text. */
export function appName(name: string | null) {
  const clean = (name ?? "")
    .replace(/[\p{C}\p{Z}]+/gu, " ")
    .trim()
    .slice(0, MAX_NAME);
  return clean || "An app without a name";
}

export type Place = { on: "web" | "computer" | "device"; label: string };

/** Where an app is, from the address it wants people sent back to. */
export function appPlace(redirectUri: string): Place {
  const { protocol, hostname, host } = new URL(redirectUri);
  if (protocol === "http:" || protocol === "https:")
    return /^(localhost|127(\.\d+){3}|\[::1\])$/.test(hostname)
      ? { on: "computer", label: "an app on your computer" }
      : { on: "web", label: host };
  return { on: "device", label: `an app on your device (${protocol})` };
}
