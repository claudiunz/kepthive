import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { InstructionsForm } from "@/components/instructions-form";
import { SyncButton } from "@/components/sync-button";
import type { KeyAccess } from "@/db/schema";
import { aiEnabled } from "@/lib/ai";
import { listApiKeys } from "@/lib/api-keys";
import { getUser } from "@/lib/auth";
import { getSyncTarget, hubUrl, unsent } from "@/lib/sync";
import { codesLeft } from "@/lib/two-factor";
import {
  disconnectSyncAction,
  receiveAction,
  revokeApiKeyAction,
  sendAction,
  setReadsNotesAction,
} from "../actions";
import { ApiKeyForm } from "./api-key-form";
import { Bookmarklet } from "./bookmarklet";
import { ConnectForm } from "./connect-form";
import { ImportForm } from "./import-form";
import {
  NewBackupCodes,
  TurnOffTwoFactor,
  TurnOnTwoFactor,
} from "./two-factor-form";

export const metadata: Metadata = { title: "Settings" };

const date = (d: Date) =>
  d.toLocaleDateString("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const ACCESS_LABELS: Record<KeyAccess, string> = {
  full: "",
  save: " · can only save",
  read: " · can save and read, without your notes",
  read_notes: " · can save and read, with your notes",
};

/** Whether this copy runs on your own computer, where nothing online can reach it. */
const isLocal = () =>
  /^https?:\/\/(localhost|127\.|\[::1\])/.test(
    process.env.BETTER_AUTH_URL ?? "",
  );

/** A card for connecting other apps. On your own computer it starts folded. */
function Connections({
  title,
  localNote,
  children,
}: {
  title: string;
  localNote: string;
  children: ReactNode;
}) {
  if (!isLocal())
    return (
      <section className="card space-y-3">
        <h2 className="font-medium">{title}</h2>
        {children}
      </section>
    );
  return (
    <details className="card group">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-4">
        <div>
          <h2 className="font-medium">{title}</h2>
          <p className="muted mt-1">{localNote}</p>
        </div>
        <span className="muted shrink-0">
          <span className="group-open:hidden">Show</span>
          <span className="hidden group-open:inline">Hide</span>
        </span>
      </summary>
      <div className="mt-4 space-y-3">{children}</div>
    </details>
  );
}

async function ApiKeys({ userId }: { userId: string }) {
  const keys = await listApiKeys(userId);

  return (
    <Connections
      title="API keys"
      localNote="Keys made here only work with the Kepthive on this computer. For kepthive.app, create them in Settings there."
    >
      <p className="muted">
        For share shortcuts and scripts. Send a key as{" "}
        <code>Authorization: Bearer kh_…</code> to the API. Anyone with a full
        access key can read, add to and share from your account. The other two
        are for AI assistants. One that can save and read adds links and notes,
        and reads your library, but not your notes unless you turn that on. One
        that can only save sees your project names, nothing else. Revoke keys
        you no longer use.
      </p>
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
                  {ACCESS_LABELS[k.access]}
                </p>
              </div>
              <div className="flex shrink-0 gap-4">
                {(k.access === "read" || k.access === "read_notes") && (
                  <form
                    action={setReadsNotesAction.bind(
                      null,
                      k.id,
                      k.access === "read",
                    )}
                  >
                    <button type="submit" className="muted hover:text-ink">
                      {k.access === "read"
                        ? "Let it read my notes"
                        : "Hide my notes"}
                    </button>
                  </form>
                )}
                <form action={revokeApiKeyAction.bind(null, k.id)}>
                  <button type="submit" className="muted hover:text-red-600">
                    Revoke
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Connections>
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
        <h2 className="font-medium">Sync with {host}</h2>
        <p className="muted mt-1">
          Copy your library between here and your account on {host}: projects,
          saves, notes, tags, summaries and drafts. It stays private there.
          Create an API key with full access in your settings on{" "}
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
              action={receiveAction}
              label={`Get everything from ${host}`}
              busy="Getting…"
              className="button"
            />
            <SyncButton
              action={sendAction.bind(null, null)}
              label={`Send everything to ${host}`}
              className="button"
            />
            <form action={disconnectSyncAction}>
              <button type="submit" className="muted hover:text-red-600">
                Disconnect
              </button>
            </form>
          </div>
          <p className="muted">
            {(await unsent(userId)).length} not sent yet. After the first time,
            each button only copies what's new. If something changed in both
            places, the newer version wins. Deleting something in one place
            doesn't delete it in the other.
          </p>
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

function SaveAnywhere() {
  // The bookmarklet runs on other sites, so it needs this site's full address.
  const site = process.env.BETTER_AUTH_URL;
  return (
    <section className="card space-y-3">
      <h2 className="font-medium">Save from anywhere</h2>
      <p className="muted">
        Drag this button to your browser's bookmarks bar. On any page, click it
        to save the page to your library, or to your Drafts to sort later.
        Select some text first to add it as a note.
      </p>
      {site ? (
        <Bookmarklet origin={new URL(site).origin} />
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

function Assistants() {
  const site = process.env.BETTER_AUTH_URL;
  if (!site) return null;
  return (
    <Connections
      title="Use it from an AI assistant"
      localNote="For AI apps on this computer. Online assistants like Muse can't reach it: set them up in the Settings of your online one, e.g. kepthive.app."
    >
      <p className="muted">
        Let Muse, or another assistant that supports MCP, answer from what you
        saved, load a project to work on it with you, and save links and notes
        to your Drafts or a project. It can't change or delete your saves.
      </p>
      <ol className="muted list-decimal space-y-1 pl-5">
        <li>
          Under API keys below, create a key that{" "}
          <strong>can save and read</strong>. It doesn't see your notes, or
          summaries written with them, unless you turn that on next to the key.
          If it should only save, choose <strong>can only save</strong>.
        </li>
        <li>
          Send your assistant this message:
          <span className="mt-1 block select-all border-l-[3px] border-honey bg-honey-soft px-2 py-1">
            Create a custom connector called Kepthive. It's a remote MCP server
            at {new URL(site).origin}/mcp using streamable HTTP, with a bearer
            token. Send the header "User-Agent: Kepthive-Connector/1.0" with
            every request. Ask me for the token securely, then list its tools.
          </span>
        </li>
        <li>
          Paste the key only where it asks for a credential, never in the chat.
        </li>
      </ol>
    </Connections>
  );
}

async function TwoFactor({ userId, on }: { userId: string; on: boolean }) {
  if (!on)
    return (
      <section className="card space-y-3">
        <h2 className="font-medium">Two-factor sign-in</h2>
        <p className="muted">
          Also ask for a code from an app on your phone when you sign in, so
          your password alone isn't enough.
        </p>
        <TurnOnTwoFactor />
      </section>
    );

  const left = await codesLeft(userId);
  return (
    <section className="card space-y-3">
      <h2 className="font-medium">Two-factor sign-in is on</h2>
      <p className="muted">
        Signing in needs your password and a code from your authenticator app.
        API keys don't need a code, so revoke those you no longer use.
      </p>
      <details>
        <summary className="cursor-pointer text-sm">
          {left} backup {left === 1 ? "code" : "codes"} left
        </summary>
        <div className="mt-3 space-y-3">
          <p className="muted">
            New codes replace the old ones, which stop working.
          </p>
          <NewBackupCodes />
        </div>
      </details>
      <details>
        <summary className="cursor-pointer text-sm">
          Turn off, or move to another phone
        </summary>
        <div className="mt-3 space-y-3">
          <p className="muted">
            To move to another phone, turn it off and set it up again there.
          </p>
          <TurnOffTwoFactor />
        </div>
      </details>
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
      <TwoFactor userId={user.id} on={user.twoFactorEnabled === true} />
      <Assistants />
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
