"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { FormCard } from "@/components/form-card";
import { TurnstileWidget } from "@/components/turnstile";
import type { LegalPages } from "@/lib/legal";
import { authenticate, type FormState } from "../actions";
import { Welcome } from "./welcome";

type Mode = "sign-in" | "sign-up";

/** What they agree to by creating an account. In a new tab, to keep the form. */
function Agreement({ terms, privacy }: LegalPages) {
  if (!terms && !privacy) return null;
  const link = (href: string, text: string) => (
    <a href={href} target="_blank" rel="noopener" className="underline">
      {text}
    </a>
  );
  return (
    <p className="muted">
      {terms && (
        <>
          By creating an account, you agree to the{" "}
          {link(terms, "terms of service")}.{" "}
        </>
      )}
      {privacy && (
        <>
          The {link(privacy, "privacy policy")} says how your information is
          used.
        </>
      )}
    </p>
  );
}

function AuthForm({
  hub,
  mode,
  onSwitch,
  captchaKey,
  legal,
  next,
  message,
}: {
  hub: boolean;
  mode: Mode;
  onSwitch: () => void;
  captchaKey: string | null;
  legal: LegalPages;
  next?: string;
  message?: string;
}) {
  const [state, action, pending] = useActionState(
    authenticate,
    {} as FormState,
  );
  const signUp = mode === "sign-up";

  return (
    <FormCard
      title={signUp ? "Become a bee" : hub ? "Get in the hive" : "Get in"}
      label="Bee account"
      aria-label={signUp ? "Create an account" : "Sign in"}
      action={action}
    >
      {message && !signUp && !state.error && (
        <p role="status" className="text-sm">
          {message}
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
            aria-label="Name"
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
            placeholder="Username, for your page in the hive"
            aria-label="Username, for your page in the hive"
            autoComplete="username"
            className="input"
          />
          <input
            name="email"
            type="email"
            required
            defaultValue={state.values?.email}
            placeholder="Email"
            aria-label="Email"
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
          aria-label="Email or username"
          autoComplete="username"
          className="input"
        />
      )}
      <input
        name="password"
        type="password"
        required
        minLength={8}
        placeholder={signUp ? "Password, at least 8 characters" : "Password"}
        aria-label="Password"
        autoComplete={signUp ? "new-password" : "current-password"}
        className="input"
      />
      {signUp && (
        <input
          name="repeat-password"
          type="password"
          required
          placeholder="Repeat your password"
          aria-label="Repeat your password"
          autoComplete="new-password"
          className="input"
        />
      )}
      {signUp && captchaKey && (
        <TurnstileWidget siteKey={captchaKey} resetKey={state} />
      )}
      {signUp && <Agreement {...legal} />}
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {/* Named in plain words too, for screen readers and password managers. */}
      <button
        type="submit"
        disabled={pending}
        aria-label={
          pending
            ? undefined
            : signUp
              ? "Become a bee: create an account"
              : "Get in: sign in"
        }
        className="button w-full py-3"
      >
        {pending
          ? signUp
            ? "Joining…"
            : "Getting in…"
          : signUp
            ? "Become a bee"
            : "Get in"}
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
        aria-label={
          signUp
            ? "Already a bee? Get in: sign in"
            : "New here? Become a bee: create an account"
        }
        className="label w-full pt-2 hover:text-ink"
      >
        {signUp ? "Already a bee? Get in" : "New here? Become a bee"}
      </button>
    </FormCard>
  );
}

/**
 * joining: start with the form to create an account.
 * hub: whether the hive is here, not on another Kepthive.
 * captchaKey: the Turnstile site key, when sign-up has a captcha.
 * legal: the terms and privacy policy, when whoever runs this has them.
 * next: the page to return to afterwards, such as a link being saved.
 * message: what they just did, such as setting a new password.
 */
export function SignIn({
  joining,
  hub,
  captchaKey,
  legal,
  next,
  message,
}: {
  joining: boolean;
  hub: boolean;
  captchaKey: string | null;
  legal: LegalPages;
  next?: string;
  message?: string;
}) {
  const [mode, setMode] = useState<Mode>(joining ? "sign-up" : "sign-in");
  return (
    <Welcome hub={hub} joining={mode === "sign-up"}>
      {/* A new form per mode, so an error from one never shows on the other. */}
      <AuthForm
        key={mode}
        hub={hub}
        mode={mode}
        captchaKey={captchaKey}
        legal={legal}
        next={next}
        message={message}
        onSwitch={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
      />
    </Welcome>
  );
}
