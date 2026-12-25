import type { Metadata } from "next";
import { connection } from "next/server";
import { captchaSiteKey } from "@/lib/captcha";
import { canResetByEmail } from "@/lib/password-reset";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Forgot password" };

export default async function ForgotPage() {
  // Settings are read when the page is served, not when it's built.
  await connection();
  return (
    <ForgotForm canEmail={canResetByEmail()} captchaKey={captchaSiteKey()} />
  );
}
