import type { Metadata } from "next";
import { connection } from "next/server";
import { captchaSiteKey } from "@/lib/captcha";
import { isHub } from "@/lib/hub";
import { canResetByEmail } from "@/lib/password-reset";
import { Welcome } from "../welcome";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Forgot password" };

export default async function ForgotPage() {
  // Settings are read when the page is served, not when it's built.
  await connection();
  return (
    <Welcome hub={isHub()}>
      <ForgotForm canEmail={canResetByEmail()} captchaKey={captchaSiteKey()} />
    </Welcome>
  );
}
