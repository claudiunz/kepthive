import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getUser } from "@/lib/auth";
import { categoryTree } from "@/lib/categories";
import { SuggestForm } from "./suggest-form";

export const metadata: Metadata = { title: "Suggest a cell" };

async function Suggest() {
  if (!(await getUser())) redirect("/sign-in");
  const parents = (await categoryTree()).map(({ id, name }) => ({ id, name }));
  return <SuggestForm parents={parents} />;
}

export default function SuggestPage() {
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-2 text-2xl font-semibold">Suggest a cell</h1>
      <p className="muted mb-6">
        A cell is a topic, such as 3D printing. An admin reviews every
        suggestion. Until then, your items stay in the closest existing cell.
      </p>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Suggest />
      </Suspense>
    </div>
  );
}
