import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { InstructionsForm } from "@/components/instructions-form";
import { SyncButton } from "@/components/sync-button";
import type { KeyAccess } from "@/db/schema";
import { aiEnabled } from "@/lib/ai";
import {
  type AiStanding,
  aiStanding,
  inUnits,
  isFree,
  isUsedUp,
  refusal,
} from "@/lib/ai-balance";
import { listApiKeys } from "@/lib/api-keys";
import { appName, appPlace } from "@/lib/apps";
import { listAssistants } from "@/lib/assistants";
import { getUser } from "@/lib/auth";
import { isLocal } from "@/lib/hub";
import { canConnect } from "@/lib/oauth";
import { getSyncTarget, hubUrl, unsent } from "@/lib/sync";
import { codesLeft } from "@/lib/two-factor";
import {
  disconnectAssistantAction,
  disconnectSyncAction,
  receiveAction,
  revokeApiKeyAction,
  sendAction,
  setAiOffAction,
  setAssistantReadsNotesAction,
  setReadsNotesAction,
} from "../actions";
import { ApiKeyForm } from "./api-key-form";
import { AssistantGuide } from "./assistant-guide";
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

/** A card for connecting other apps. On your own computer it starts folded. */
function Connections({
  id,
  title,
  localNote,
  children,
}: {
  id?: string;
  title: string;
  localNote: string;
  children: ReactNode;
}) {
  if (!isLocal())
    return (
      <section id={id} className="card space-y-3">
        <h2 className="font-medium">{title}</h2>
        {children}
      </section>
    );
  return (
    <details id={id} className="card group">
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

/** A key or an assistant: what it can do, and buttons to change that. */
function AccessRow({
  name,
  id,
  added,
  row,
  readNotes,
  remove,
  removeLabel,
}: {
  name: string;
  /** Tells apart those with the same name. */
  id: ReactNode;
  added: string;
  row: { access: KeyAccess; createdAt: Date; lastUsedAt: Date | null };
  readNotes: (allowed: boolean) => Promise<void>;
  remove: () => Promise<void>;
  removeLabel: string;
}) {
  const { access, createdAt, lastUsedAt } = row;
  return (
    <li className="flex flex-col justify-between gap-x-3 gap-y-1 py-2 sm:flex-row sm:items-center">
      <div className="min-w-0">
        <p className="truncate font-medium">{name}</p>
        <p className="muted text-xs">
          {id} · {added} {date(createdAt)} ·{" "}
          {lastUsedAt ? `last used ${date(lastUsedAt)}` : "never used"}
          {ACCESS_LABELS[access]}
        </p>
      </div>
      <div className="flex shrink-0 gap-4">
        {(access === "read" || access === "read_notes") && (
          <form action={readNotes.bind(null, access === "read")}>
            <button type="submit" className="muted hover:text-ink">
              {access === "read" ? "Let it read my notes" : "Hide my notes"}
            </button>
          </form>
        )}
        <form action={remove}>
          <button type="submit" className="muted hover:text-red-600">
            {removeLabel}
          </button>
        </form>
      </div>
    </li>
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
        reads and sorts your honey and nectar, but doesn't see your notes unless
        you turn that on. One that can only save sees your jar names, nothing
        else. Revoke keys you no longer use.
      </p>
      <ApiKeyForm />
      {keys.length > 0 && (
        <ul className="divide-y divide-stone-100 text-sm dark:divide-neutral-800">
          {keys.map((k) => (
            <AccessRow
              key={k.id}
              name={k.name}
              id={<code>{k.start}…</code>}
              added="created"
              row={k}
              readNotes={setReadsNotesAction.bind(null, k.id)}
              remove={revokeApiKeyAction.bind(null, k.id)}
              removeLabel="Revoke"
            />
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
          Copy your honey between here and your account on {host}: jars, saves,
          notes, tags, summaries and nectar. It stays private there. Create an
          API key with full access in your settings on{" "}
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

/** What's left of their paid month, and until when. */
function Balance({ standing }: { standing: AiStanding }) {
  const { left, endsAt } = standing;
  if (left === null || endsAt === null) return null;
  return (
    <div className="space-y-1 text-sm">
      <p>
        <span className="font-medium">
          {isUsedUp(standing) ? refusal(standing) : `${inUnits(left)} left.`}
        </span>{" "}
        Your month ends on {date(endsAt)}.
      </p>
      <p className="muted">
        Saving a link usually takes a few, and links Kepthive already knows are
        free. Each paid month starts afresh, so what's left doesn't carry over.
        When it's all used you can still save: links are filled in from their
        page.
      </p>
    </div>
  );
}

async function Ai({
  userId,
  instructions,
}: {
  userId: string;
  instructions: string | null;
}) {
  if (!aiEnabled()) {
    return (
      <section className="card space-y-2">
        <h2 className="font-medium">AI</h2>
        <p className="muted">
          AI is off on this instance, so saves are built from the page itself
          and you choose the cell and tags. To turn it on, set AI_PROVIDER and
          AI_MODEL (see the README).
        </p>
      </section>
    );
  }

  const standing = await aiStanding(userId);
  if (isFree(standing)) {
    return (
      <section className="card space-y-2">
        <h2 className="font-medium">AI</h2>
        <p className="muted">
          Free accounts don't include Kepthive's own AI: links are filled in
          from their page, and you choose the cell and tags. You can{" "}
          <a href="#assistants" className="underline">
            connect your own AI assistant
          </a>{" "}
          to save, search and use your honey.
        </p>
      </section>
    );
  }
  return (
    <section className="card space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-medium">AI is {standing.off ? "off" : "on"}</h2>
          <p className="muted mt-1">
            {standing.off
              ? "What you save is filled in from the page alone, and none of it goes to the AI."
              : "It describes what you save and writes your private summaries."}
          </p>
        </div>
        <form action={setAiOffAction.bind(null, !standing.off)}>
          <button type="submit" className="button-outline whitespace-nowrap">
            Turn {standing.off ? "on" : "off"}
          </button>
        </form>
      </div>
      {!standing.off && (
        <>
          <Balance standing={standing} />
          <div className="space-y-3">
            <h3 className="font-medium">Summary instructions</h3>
            <p className="muted">
              How the AI writes your private summary of each save. They never
              change what others see. Jars can add their own on top.
            </p>
            <InstructionsForm
              projectId={null}
              initial={instructions}
              placeholder="e.g. Use bullet points. Always say if it's free and what it costs, and list any steps."
            />
          </div>
        </>
      )}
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
        to save the page to your honey, or to your nectar to sort later. Select
        some text first to add it as a note.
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

async function Assistants({ userId }: { userId: string }) {
  const site = process.env.BETTER_AUTH_URL;
  if (!site) return null;
  const connected = await listAssistants(userId);
  return (
    <Connections
      id="assistants"
      title="Use it from an AI assistant"
      localNote="For AI apps on this computer. Online assistants, like ChatGPT and Claude, can't reach it: set them up in the Settings of your online one, e.g. kepthive.app."
    >
      <p className="muted">
        Let ChatGPT, Claude, or another assistant that supports MCP, answer from
        what you saved, open a jar to work on it with you, save links and notes
        to your nectar or a jar, and sort your nectar and saves into jars. It
        can't edit or delete your saves.
      </p>
      {connected.length > 0 && (
        <div>
          <h3 className="label">Connected by signing in</h3>
          <ul className="divide-y divide-stone-100 text-sm dark:divide-neutral-800">
            {connected.map((a) => (
              <AccessRow
                key={a.clientId}
                name={appName(a.name)}
                id={appPlace(a.redirectUri).label}
                added="connected"
                row={a}
                readNotes={setAssistantReadsNotesAction.bind(null, a.clientId)}
                remove={disconnectAssistantAction.bind(null, a.clientId)}
                removeLabel="Disconnect"
              />
            ))}
          </ul>
        </div>
      )}
      <AssistantGuide
        address={`${new URL(site).origin}/mcp`}
        local={isLocal()}
        canConnect={canConnect()}
      />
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
        API keys and connected assistants don't need a code, so remove those you
        no longer use.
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
            To move to another phone, turn it off and set it up again there. It
            needs a code from the phone you use now, or a backup code.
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
      <Ai userId={user.id} instructions={user.instructions ?? null} />
      <section className="card space-y-3">
        <h2 className="font-medium">Import</h2>
        <p className="muted">
          Bring your links from a browser or another app. Export your bookmarks
          as HTML, or Pocket, Raindrop or Karakeep as CSV, HTML or JSON. Folders
          become jars, and links you already saved are skipped.
        </p>
        <ImportForm />
      </section>
      <TwoFactor userId={user.id} on={user.twoFactorEnabled === true} />
      <Assistants userId={user.id} />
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
