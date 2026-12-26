import type { Metadata } from "next";
import { isHub } from "@/lib/hub";
import { Welcome } from "../welcome";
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
  return (
    <Welcome hub={isHub()}>
      <ResetForm token={typeof token === "string" ? token : ""} />
    </Welcome>
  );
}
