import type { Metadata } from "next";
import { isHub } from "@/lib/hub";
import { Welcome } from "../welcome";
import { CodeForm } from "./code-form";

export const metadata: Metadata = { title: "Enter your code" };

export default async function CodePage({
  searchParams,
}: PageProps<"/sign-in/code">) {
  const { next } = await searchParams;
  return (
    <Welcome hub={isHub()}>
      <CodeForm next={typeof next === "string" ? next : undefined} />
    </Welcome>
  );
}
