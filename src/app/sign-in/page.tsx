"use client";

import { useActionState, useState } from "react";
import { authenticate, type FormState } from "../actions";

type Mode = "sign-in" | "sign-up";

function AuthForm({ mode, onSwitch }: { mode: Mode; onSwitch: () => void }) {
  const [state, action, pending] = useActionState(
    authenticate,
    {} as FormState,
  );
  const signUp = mode === "sign-up";

  return (
    <form action={action} className="mx-auto max-w-sm space-y-3 py-8">
      <h1 className="text-2xl font-semibold">
        {signUp ? "Create an account" : "Sign in"}
      </h1>
      <input type="hidden" name="mode" value={mode} />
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
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button type="submit" disabled={pending} className="button w-full">
        {pending
          ? signUp
            ? "Creating…"
            : "Signing in…"
          : signUp
            ? "Create account"
            : "Sign in"}
      </button>
      <button type="button" onClick={onSwitch} className="muted w-full">
        {signUp ? "Have an account? Sign in" : "New here? Create an account"}
      </button>
    </form>
  );
}

export default function SignInPage() {
  const [mode, setMode] = useState<Mode>("sign-in");
  // A new form per mode, so an error from one never shows on the other.
  return (
    <AuthForm
      key={mode}
      mode={mode}
      onSwitch={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
    />
  );
}
