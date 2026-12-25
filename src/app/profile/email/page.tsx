import type { Metadata } from "next";
import { emailFor } from "@/lib/email-change";
import { ConfirmForm } from "./confirm-form";

export const metadata: Metadata = {
  title: "Confirm your new email",
  // The address holds the link's token, so never pass it on to other sites.
  referrer: "no-referrer",
};

export default async function ConfirmEmailPage({
  searchParams,
}: PageProps<"/profile/email">) {
  const { token } = await searchParams;
  const link = typeof token === "string" ? token : "";
  return <ConfirmForm token={link} email={await emailFor(link)} />;
}
