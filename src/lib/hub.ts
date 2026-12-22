// The hub (kepthive.app, or HUB_URL): where public sharing happens.

const origin = (url: string | undefined) => {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
};

/** Whether this instance is the hub: where public sharing happens. */
export const isHub = () => hubUrl() === null;

/** The hub's address, or null on the hub itself, where there's nothing to sync to. */
export function hubUrl() {
  const hub = origin(process.env.HUB_URL || "https://kepthive.app");
  return hub && hub !== origin(process.env.BETTER_AUTH_URL) ? hub : null;
}
