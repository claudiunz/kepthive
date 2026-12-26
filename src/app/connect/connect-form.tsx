"use client";

import { useActionState, useState } from "react";
import { FormCard } from "@/components/form-card";
import type { Place } from "@/lib/apps";
import { connectAction, type FormState } from "../actions";

const CHOICES = [
  {
    value: "read",
    title: "Save and read",
    details:
      "Search and open what you saved, sort your nectar and saves into jars, and save links and notes.",
  },
  {
    value: "save",
    title: "Only save",
    details: "Save links and notes. It sees your jar names, nothing else.",
  },
];

/** Shows who wants to connect, and lets the person decide what it can do. */
export function ConnectForm({
  query,
  app,
  place,
  account,
  needsPassword,
  signIn,
}: {
  /** The app's signed request, to send back with the answer. */
  query: string;
  app: string;
  place: Place;
  account: string;
  needsPassword: boolean;
  /** Where to sign in with another account. */
  signIn: string;
}) {
  const [state, action, pending] = useActionState(
    connectAction.bind(null, query),
    {} as FormState,
  );
  // Kept here, as the form is cleared after a wrong password.
  const [access, setAccess] = useState("read");
  const [notes, setNotes] = useState(false);

  return (
    <FormCard title="Connect to Kepthive" action={action}>
      <p className="break-words">
        <strong>{app}</strong> wants to use your honey: the links and notes you
        saved. It will be connected to{" "}
        <strong className="wrap-anywhere">{place.label}</strong>.
      </p>
      <p className="border-l-[3px] border-honey bg-honey-soft px-3 py-2 text-sm text-ink">
        {place.on === "web"
          ? "Is that the site you came from? Any app can call itself what it likes, so go by the address."
          : "Only allow it if you just started this yourself, from an app you trust on this device. Kepthive can't check which app it is."}
      </p>

      <fieldset className="space-y-2">
        <legend className="label pb-2">What it can do</legend>
        {CHOICES.map(({ value, title, details }) => (
          <label
            key={value}
            className="flex cursor-pointer items-start gap-3 text-sm"
          >
            <input
              type="radio"
              name="access"
              value={value}
              checked={access === value}
              onChange={() => setAccess(value)}
              className="mt-1 shrink-0"
            />
            <span>
              <span className="font-medium">{title}</span>
              <span className="muted block">{details}</span>
            </span>
          </label>
        ))}
        {access === "read" && (
          <label className="flex cursor-pointer items-start gap-3 pt-1 text-sm">
            <input
              type="checkbox"
              name="notes"
              checked={notes}
              onChange={() => setNotes(!notes)}
              className="mt-1 shrink-0"
            />
            <span>
              <span className="font-medium">Also read my notes</span>
              <span className="muted block">
                And summaries written with them. You can change this later.
              </span>
            </span>
          </label>
        )}
      </fieldset>
      <p className="muted text-sm">
        It can't edit or delete your saves. Disconnect it at any time in
        Settings.
      </p>

      {needsPassword && (
        <input
          name="password"
          type="password"
          placeholder="Your password, to allow it"
          aria-label="Your password"
          autoComplete="current-password"
          className="input"
        />
      )}
      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <div className="flex gap-3 pt-1">
        <button
          type="submit"
          name="answer"
          value="allow"
          disabled={pending}
          className="button grow py-3"
        >
          {pending ? "One moment…" : "Allow"}
        </button>
        <button
          type="submit"
          name="answer"
          value="cancel"
          disabled={pending}
          className="button-outline grow py-3"
        >
          Cancel
        </button>
      </div>
      <p className="muted break-words pt-1 text-center text-sm">
        Signed in as {account}.{" "}
        <a href={signIn} className="underline">
          Use another account
        </a>
      </p>
    </FormCard>
  );
}
