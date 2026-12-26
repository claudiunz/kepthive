import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Couldn't connect" };

/** Where someone ends up when the app they came from asked for it wrongly. */
export default async function ConnectErrorPage({
  searchParams,
}: PageProps<"/connect/error">) {
  const { error } = await searchParams;
  // It's in the address, so anyone could put a message there. Codes only.
  const code =
    typeof error === "string" && /^[a-z_]{1,40}$/i.test(error) ? error : null;
  return (
    <div className="mx-auto max-w-md space-y-4 py-16 text-center">
      <h1 className="text-4xl">Couldn't connect</h1>
      <p className="text-ink-2">
        Nothing was connected. Go back to the app and try again from there. If
        it keeps happening, remove Kepthive from the app and add it again.
      </p>
      {code && (
        <p className="muted text-sm">
          If you report it, mention <code>{code}</code>.
        </p>
      )}
      <Link href="/settings" className="button">
        Settings
      </Link>
    </div>
  );
}
