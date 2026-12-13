import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { InstructionsForm } from "@/components/instructions-form";
import { aiEnabled } from "@/lib/ai";
import { getUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Settings" };

async function Settings() {
  const user = await getUser();
  if (!user) redirect("/sign-in");

  if (!aiEnabled()) {
    return (
      <section className="card space-y-2">
        <h2 className="font-medium">AI</h2>
        <p className="muted">
          AI is off on this instance, so saves are built from the page itself
          and you choose the category and tags. To turn it on, set AI_PROVIDER
          and AI_MODEL (see the README).
        </p>
      </section>
    );
  }

  return (
    <section className="card space-y-3">
      <h2 className="font-medium">Summary instructions</h2>
      <p className="muted">
        How the AI writes your private summary of each save. They never change
        what others see. Projects can add their own on top.
      </p>
      <InstructionsForm
        projectId={null}
        initial={user.instructions ?? null}
        placeholder="e.g. Use bullet points. Always say if it's free and what it costs, and list any steps."
      />
    </section>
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
