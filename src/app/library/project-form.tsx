"use client";

import { useActionState } from "react";
import { createProjectAction, type FormState } from "../actions";

export function ProjectForm() {
  const [state, action, pending] = useActionState(
    createProjectAction,
    {} as FormState,
  );

  return (
    <form action={action} className="mt-2 space-y-2 px-1">
      <input
        name="name"
        required
        maxLength={80}
        placeholder="Project name, e.g. Thesis literature review"
        defaultValue={state.values?.name}
        className="input"
      />
      <textarea
        name="description"
        rows={2}
        placeholder="What is it for? (optional)"
        defaultValue={state.values?.description}
        className="input"
      />
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button type="submit" disabled={pending} className="button w-full">
        Create project
      </button>
    </form>
  );
}
