import type { Metadata } from "next";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = {
  title: "Set a new password",
  // The address holds the link's token, so never pass it on to other sites.
  referrer: "no-referrer",
};

export default async function ResetPage({
  searchParams,
}: PageProps<"/sign-in/reset">) {
  const { token } = await searchParams;
  return <ResetForm token={typeof token === "string" ? token : ""} />;
}
