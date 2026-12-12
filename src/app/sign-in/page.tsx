"use client";

import { useActionState, useState } from "react";
import { authenticate, type FormState } from "../actions";

export default function SignInPage() {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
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
      {signUp && (
        <>
          <input name="name" required placeholder="Name" className="input" />
          <input
            name="username"
            required
            minLength={3}
            maxLength={30}
            pattern="[a-zA-Z0-9_.]+"
            placeholder="Username, for your public hive"
            autoComplete="username"
            className="input"
          />
        </>
      )}
      <input
        name="email"
        type="email"
        required
        placeholder="Email"
        autoComplete="email"
        className="input"
      />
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
        {signUp ? "Create account" : "Sign in"}
      </button>
      <button
        type="button"
        onClick={() => setMode(signUp ? "sign-in" : "sign-up")}
        className="muted w-full"
      >
        {signUp ? "Have an account? Sign in" : "New here? Create an account"}
      </button>
    </form>
  );
}
