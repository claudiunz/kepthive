"use client";

import { type ReactNode, useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import type { Setup } from "@/lib/two-factor";
import {
  newBackupCodesAction,
  setUpTwoFactorAction,
  type TwoFactorState,
  turnOffTwoFactorAction,
  turnOnTwoFactorAction,
} from "../actions";

function ErrorText({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-sm text-red-600">
      {children}
    </p>
  );
}

/**
 * Asks for the password again, so an open laptop isn't enough. needsCode: and
 * for a code, once two-factor sign-in is on.
 */
function PasswordForm({
  action,
  error,
  pending,
  needsCode = false,
  children,
}: {
  action: (form: FormData) => void;
  error?: string;
  pending: string;
  needsCode?: boolean;
  children: ReactNode;
}) {
  return (
    <form action={action} className="space-y-2">
      <div className="flex flex-wrap gap-2 sm:flex-nowrap">
        <input
          name="password"
          type="password"
          required
          placeholder="Your password"
          aria-label="Your password"
          autoComplete="current-password"
          className="input"
        />
        {needsCode && (
          <input
            name="code"
            required
            placeholder="6-digit or backup code"
            aria-label="6-digit code from your app, or a backup code"
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
            className="input"
          />
        )}
        <SubmitButton pending={pending} className="button shrink-0">
          {children}
        </SubmitButton>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

function BackupCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3 border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
      <p>
        <strong className="font-medium">Keep these backup codes</strong>{" "}
        somewhere other than your phone, such as a password manager. Each one
        signs you in once if you lose your phone. You won't see them again.
      </p>
      <ul className="grid grid-cols-2 gap-1 font-mono">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <button
        type="button"
        className="button-outline"
        onClick={async () => {
          await navigator.clipboard.writeText(codes.join("\n"));
          setCopied(true);
          setTimeout(() => setCopied(false), 1000);
        }}
      >
        {copied ? "Copied" : "Copy codes"}
      </button>
    </div>
  );
}

function FinishSetup({ setup }: { setup: Setup }) {
  const [state, action] = useActionState(
    turnOnTwoFactorAction,
    {} as TwoFactorState,
  );
  const { size, path } = setup.qr;

  return (
    <ol className="list-decimal space-y-5 pl-5 text-sm">
      <li className="space-y-3">
        <p>
          Scan this with an authenticator app, such as Google Authenticator,
          1Password or Apple Passwords. On your phone already?{" "}
          <a href={setup.uri} className="underline">
            Open it in your app
          </a>
          .
        </p>
        {/* Black on white in dark mode too, or some apps can't read it. */}
        <svg
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label="QR code for your authenticator app"
          shapeRendering="crispEdges"
          className="size-48 bg-white"
        >
          <path d={path} fill="#000" />
        </svg>
        <p>
          Can't scan it? Type in this key:{" "}
          <code className="select-all break-all font-mono">{setup.secret}</code>
        </p>
      </li>
      <li>
        <BackupCodes codes={setup.backupCodes} />
      </li>
      <li>
        <form action={action} className="space-y-2">
          <p>
            Type the 6 digits the app shows. This signs out your other devices.
          </p>
          <div className="flex flex-wrap gap-2 sm:flex-nowrap">
            <input
              name="code"
              required
              placeholder="6-digit code"
              aria-label="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              className="input font-mono"
            />
            <SubmitButton pending="Checking…" className="button shrink-0">
              Turn on
            </SubmitButton>
          </div>
          <ErrorText>{state.error}</ErrorText>
        </form>
      </li>
    </ol>
  );
}

export function TurnOnTwoFactor() {
  const [state, action] = useActionState(
    setUpTwoFactorAction,
    {} as TwoFactorState,
  );
  if (state.setup) return <FinishSetup setup={state.setup} />;
  return (
    <PasswordForm action={action} error={state.error} pending="Checking…">
      Set up
    </PasswordForm>
  );
}

export function NewBackupCodes() {
  const [state, action] = useActionState(
    newBackupCodesAction,
    {} as TwoFactorState,
  );
  if (state.backupCodes) return <BackupCodes codes={state.backupCodes} />;
  return (
    <PasswordForm
      action={action}
      error={state.error}
      pending="Making…"
      needsCode
    >
      Get new codes
    </PasswordForm>
  );
}

export function TurnOffTwoFactor() {
  const [state, action] = useActionState(
    turnOffTwoFactorAction,
    {} as TwoFactorState,
  );
  return (
    <PasswordForm
      action={action}
      error={state.error}
      pending="Turning off…"
      needsCode
    >
      Turn off
    </PasswordForm>
  );
}
