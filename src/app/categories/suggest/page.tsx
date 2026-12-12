import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getUser } from "@/lib/auth";
import { categoryTree } from "@/lib/categories";
import { SuggestForm } from "./suggest-form";

export const metadata: Metadata = { title: "Suggest a category" };

async function Suggest() {
  if (!(await getUser())) redirect("/sign-in");
  const parents = (await categoryTree()).map(({ id, name }) => ({ id, name }));
  return <SuggestForm parents={parents} />;
}

export default function SuggestPage() {
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-2 text-2xl font-semibold">Suggest a category</h1>
      <p className="muted mb-6">
        An admin reviews every suggestion. Until then, your items stay in the
        closest existing category.
      </p>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Suggest />
      </Suspense>
    </div>
  );
}
