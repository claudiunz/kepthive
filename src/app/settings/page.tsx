import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { InstructionsForm } from "@/components/instructions-form";
import { SyncButton } from "@/components/sync-button";
import { aiEnabled } from "@/lib/ai";
import { listApiKeys } from "@/lib/api-keys";
import { getUser } from "@/lib/auth";
import { getSyncTarget, hubUrl, unsynced } from "@/lib/sync";
import { isPlainHost } from "@/lib/urls";
import { disconnectSyncAction, revokeApiKeyAction } from "../actions";
import { ApiKeyForm } from "./api-key-form";
import { Bookmarklet } from "./bookmarklet";
import { ConnectForm } from "./connect-form";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Settings" };

const date = (d: Date) =>
  d.toLocaleDateString("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

async function ApiKeys({ userId }: { userId: string }) {
  const keys = await listApiKeys(userId);

  return (
    <section className="card space-y-4">
      <div>
        <h2 className="font-medium">API keys</h2>
        <p className="muted mt-1">
          For share shortcuts and scripts. Send a key as{" "}
          <code>Authorization: Bearer kh_…</code> to the API. Anyone with a key
          can read and add to your library, so revoke keys you no longer use.
        </p>
      </div>
      <ApiKeyForm />
      {keys.length > 0 && (
        <ul className="divide-y divide-stone-100 text-sm dark:divide-neutral-800">
          {keys.map((k) => (
            <li
              key={k.id}
              className="flex items-center justify-between gap-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{k.name}</p>
                <p className="muted text-xs">
                  <code>{k.start}…</code> · created {date(k.createdAt)} ·{" "}
                  {k.lastUsedAt
                    ? `last used ${date(k.lastUsedAt)}`
                    : "never used"}
                </p>
              </div>
              <form action={revokeApiKeyAction.bind(null, k.id)}>
                <button type="submit" className="muted hover:text-red-600">
                  Revoke
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function Sync({ userId }: { userId: string }) {
  const hub = hubUrl();
  // On the hub itself there's nothing to sync to.
  if (!hub) return null;
  const host = new URL(hub).host;
  const target = await getSyncTarget(userId);

  return (
    <section className="card space-y-4">
      <div>
        <h2 className="font-medium">Sync to {host}</h2>
        <p className="muted mt-1">
          Send your saves, as they are, to your account on {host}. Nothing is
          read or summarised again there. Create an API key in your settings on{" "}
          <a href={`${hub}/settings`} className="underline">
            {host}
          </a>{" "}
          and paste it here.
        </p>
      </div>
      {target ? (
        <div className="space-y-3 text-sm">
          <p>
            Connected to <span className="font-medium">{host}</span>
            {target.username && (
              <>
                {" "}
                as <span className="font-medium">{target.username}</span>
              </>
            )}
            .
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <SyncButton
              saveId={null}
              label={`Sync all changes (${(await unsynced(userId)).length})`}
              className="button"
            />
            <form action={disconnectSyncAction}>
              <button type="submit" className="muted hover:text-red-600">
                Disconnect
              </button>
            </form>
          </div>
        </div>
      ) : (
        <ConnectForm host={host} />
      )}
    </section>
  );
}

function Ai({ instructions }: { instructions: string | null }) {
  if (!aiEnabled()) {
    return (
      <section className="card space-y-2">
        <h2 className="font-medium">AI</h2>
        <p className="muted">
          AI is off on this instance, so saves are built from the page itself
          and you choose the category and tags. To turn it on, set AI_PROVIDER
          and AI_MODEL (see the README).
        </p>
      </section>
    );
  }

  return (
    <section className="card space-y-3">
      <h2 className="font-medium">Summary instructions</h2>
      <p className="muted">
        How the AI writes your private summary of each save. They never change
        what others see. Projects can add their own on top.
      </p>
      <InstructionsForm
        projectId={null}
        initial={instructions}
        placeholder="e.g. Use bullet points. Always say if it's free and what it costs, and list any steps."
      />
    </section>
  );
}

/** This site's public address, for links that work from other sites. */
/** This site's address: from BETTER_AUTH_URL, or else the request's own. */
async function siteOrigin() {
  const configured = process.env.BETTER_AUTH_URL;
  if (configured) return new URL(configured).origin;
  const from = await headers();
  const host = from.get("x-forwarded-host") ?? from.get("host");
  const proto = from.get("x-forwarded-proto") === "http" ? "http" : "https";
  try {
    const site = new URL(`${proto}://${host}`);
    // Headers can say anything: keep only a bare host, nothing tacked on.
    return host && isPlainHost(host) ? site.origin : null;
  } catch {
    return null;
  }
}

async function SaveAnywhere() {
  const origin = await siteOrigin();
  return (
    <section className="card space-y-3">
      <h2 className="font-medium">Save from anywhere</h2>
      <p className="muted">
        Drag this button to your browser's bookmarks bar. On any page, click it
        to save the page to your library. Select some text first to add it as a
        note.
      </p>
      {origin ? (
        <Bookmarklet origin={origin} />
      ) : (
        <p className="muted text-sm">
          Set BETTER_AUTH_URL to this site's address to get the button.
        </p>
      )}
      <p className="muted text-sm">
        Can't see the bookmarks bar? Press Ctrl+Shift+B, or ⌘+Shift+B on a Mac.
      </p>
    </section>
  );
}

async function Settings() {
  const user = await getUser();
  if (!user) redirect("/sign-in");

  return (
    <div className="space-y-6">
      <SaveAnywhere />
      <Ai instructions={user.instructions ?? null} />
      <section className="card space-y-3">
        <h2 className="font-medium">Import</h2>
        <p className="muted">
          Bring your links from a browser or another app. Export your bookmarks
          as HTML, or Pocket, Raindrop or Karakeep as CSV, HTML or JSON. Folders
          become projects, and links you already saved are skipped.
        </p>
        <ImportForm />
      </section>
      <ApiKeys userId={user.id} />
      <Sync userId={user.id} />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Settings</h1>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Settings />
      </Suspense>
    </>
  );
}
