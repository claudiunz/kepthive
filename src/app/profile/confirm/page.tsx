import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { ConfirmForm } from "./confirm-form";

export const metadata: Metadata = {
  title: "Confirm your email",
  // The address holds the link's token, so never pass it on to other sites.
  referrer: "no-referrer",
};

export default async function ConfirmPage({
  searchParams,
}: PageProps<"/profile/confirm">) {
  const { token } = await searchParams;
  const link = typeof token === "string" ? token : "";
  const user = await getUser();
  if (!user) {
    const here = `/profile/confirm?token=${encodeURIComponent(link)}`;
    redirect(`/sign-in?next=${encodeURIComponent(here)}`);
  }
  return (
    <ConfirmForm
      token={link}
      email={user.email}
      confirmed={user.emailVerified}
    />
  );
}
