"use client";

import { useActionState } from "react";
import { type FormState, suggestCategoryAction } from "@/app/actions";

export function SuggestForm({
  parents,
}: {
  parents: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(
    suggestCategoryAction,
    {} as FormState,
  );

  return (
    <form action={action} className="space-y-3">
      <input
        name="name"
        required
        placeholder="Name, e.g. 3D printing"
        defaultValue={state.values?.name}
        className="input"
      />
      <select
        name="parentId"
        defaultValue={state.values?.parentId ?? ""}
        className="input"
      >
        <option value="">New top-level category</option>
        {parents.map((p) => (
          <option key={p.id} value={p.id}>
            Inside {p.name}
          </option>
        ))}
      </select>
      <textarea
        name="description"
        required
        rows={4}
        placeholder="What belongs here? Add a few example links."
        defaultValue={state.values?.description}
        className="input"
      />
      {state.message && <p className="text-sm">{state.message}</p>}
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button type="submit" disabled={pending} className="button w-full">
        Send suggestion
      </button>
    </form>
  );
}
