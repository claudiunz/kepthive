import type { Metadata } from "next";
import { CodeForm } from "./code-form";

export const metadata: Metadata = { title: "Enter your code" };

export default async function CodePage({
  searchParams,
}: PageProps<"/sign-in/code">) {
  const { next } = await searchParams;
  return <CodeForm next={typeof next === "string" ? next : undefined} />;
}
