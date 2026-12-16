"use client";

import { useActionState, useState } from "react";
import { TurnstileWidget } from "@/components/turnstile";
import { authenticate, type FormState } from "../actions";

type Mode = "sign-in" | "sign-up";

function AuthForm({
  mode,
  onSwitch,
  captchaKey,
  next,
}: {
  mode: Mode;
  onSwitch: () => void;
  captchaKey: string | null;
  next?: string;
}) {
  const [state, action, pending] = useActionState(
    authenticate,
    {} as FormState,
  );
  const signUp = mode === "sign-up";

  return (
    <form
      action={action}
      className="relative mx-auto w-full max-w-md border-[1.5px] border-ink bg-card shadow-[10px_10px_0_var(--kh-ink)]"
    >
      <span
        aria-hidden="true"
        className="absolute -top-3 left-1/2 size-6 -translate-x-1/2 rounded-full border-[1.5px] border-ink bg-paper"
      />
      <div className="flex items-center justify-between border-b-[1.5px] border-ink bg-honey px-5 py-3.5 font-mono text-xs font-medium uppercase tracking-[0.08em] text-[#17140f]">
        <span>Library card</span>
        <span>Nº ———</span>
      </div>
      <div className="space-y-3 p-5 pt-6">
        <h1 className="pb-2 text-4xl">
          {signUp ? "Get a library card" : "Sign in"}
        </h1>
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
        <button
          type="button"
          onClick={onSwitch}
          className="label w-full pt-2 hover:text-ink"
        >
          {signUp ? "Have an account? Sign in" : "New here? Get a library card"}
        </button>
      </div>
    </form>
  );
}

/**
 * captchaKey: the Turnstile site key, when sign-up has a captcha.
 * next: the page to return to afterwards, such as a link being saved.
 */
export function SignIn({
  captchaKey,
  next,
}: {
  captchaKey: string | null;
  next?: string;
}) {
  const [mode, setMode] = useState<Mode>("sign-in");
  // A new form per mode, so an error from one never shows on the other.
  return (
    <AuthForm
      key={mode}
      mode={mode}
      captchaKey={captchaKey}
      next={next}
      onSwitch={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
    />
  );
}
