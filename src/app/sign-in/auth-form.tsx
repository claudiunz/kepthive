"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { LibraryCard } from "@/components/library-card";
import { TurnstileWidget } from "@/components/turnstile";
import { authenticate, type FormState } from "../actions";

type Mode = "sign-in" | "sign-up";

function AuthForm({
  mode,
  onSwitch,
  captchaKey,
  next,
  passwordChanged,
}: {
  mode: Mode;
  onSwitch: () => void;
  captchaKey: string | null;
  next?: string;
  passwordChanged: boolean;
}) {
  const [state, action, pending] = useActionState(
    authenticate,
    {} as FormState,
  );
  const signUp = mode === "sign-up";

  return (
    <LibraryCard
      title={signUp ? "Get a library card" : "Sign in"}
      action={action}
    >
      {passwordChanged && !signUp && !state.error && (
        <p role="status" className="text-sm">
          Your password is changed. Sign in with the new one.
        </p>
      )}
      <input type="hidden" name="mode" value={mode} />
      {next && <input type="hidden" name="next" value={next} />}
      {signUp ? (
        <>
          <input
            name="name"
            required
            defaultValue={state.values?.name}
            placeholder="Name"
            autoComplete="name"
            className="input"
          />
          <input
            name="username"
            required
            minLength={3}
            maxLength={30}
            pattern="[a-zA-Z0-9_.]+"
            defaultValue={state.values?.username}
            placeholder="Username, for your public hive"
            autoComplete="username"
            className="input"
          />
          <input
            name="email"
            type="email"
            required
            defaultValue={state.values?.email}
            placeholder="Email"
            autoComplete="email"
            className="input"
          />
        </>
      ) : (
        <input
          name="login"
          required
          defaultValue={state.values?.login}
          placeholder="Email or username"
          autoComplete="username"
          className="input"
        />
      )}
      <input
        name="password"
        type="password"
        required
        minLength={8}
        placeholder="Password"
        autoComplete={signUp ? "new-password" : "current-password"}
        className="input"
      />
      {signUp && captchaKey && (
        <TurnstileWidget siteKey={captchaKey} resetKey={state} />
      )}
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button type="submit" disabled={pending} className="button w-full py-3">
        {pending
          ? signUp
            ? "Creating…"
            : "Signing in…"
          : signUp
            ? "Create account"
            : "Sign in"}
      </button>
      {!signUp && (
        <Link
          href="/sign-in/forgot"
          className="label block pt-2 text-center hover:text-ink"
        >
          Forgot password?
        </Link>
      )}
      <button
        type="button"
        onClick={onSwitch}
        className="label w-full pt-2 hover:text-ink"
      >
        {signUp ? "Have an account? Sign in" : "New here? Get a library card"}
      </button>
    </LibraryCard>
  );
}

/**
 * captchaKey: the Turnstile site key, when sign-up has a captcha.
 * next: the page to return to afterwards, such as a link being saved.
 * passwordChanged: they come from setting a new password.
 */
export function SignIn({
  captchaKey,
  next,
  passwordChanged,
}: {
  captchaKey: string | null;
  next?: string;
  passwordChanged: boolean;
}) {
  const [mode, setMode] = useState<Mode>("sign-in");
  // A new form per mode, so an error from one never shows on the other.
  return (
    <AuthForm
      key={mode}
      mode={mode}
      captchaKey={captchaKey}
      next={next}
      passwordChanged={passwordChanged}
      onSwitch={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
    />
  );
}
