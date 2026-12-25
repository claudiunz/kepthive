// The hub (kepthive.app, or HUB_URL): where the hive is, and what this copy is.

const origin = (url: string | undefined) => {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
};

/** Whether this instance is the hub: where the hive is. */
export const isHub = () => hubUrl() === null;

/** The hub's address, or null on the hub itself, where there's nothing to sync to. */
export function hubUrl() {
  const hub = origin(process.env.HUB_URL || "https://kepthive.app");
  return hub && hub !== origin(process.env.BETTER_AUTH_URL) ? hub : null;
}

/** Whether this copy runs on your own computer, where nothing online can reach it. */
export const isLocal = () =>
  /^https?:\/\/(localhost|127(\.\d+){3}|\[::1\])(:\d+)?(\/|$)/.test(
    process.env.BETTER_AUTH_URL ?? "",
  );
