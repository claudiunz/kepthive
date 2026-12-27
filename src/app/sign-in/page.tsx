import { connection } from "next/server";
import { captchaSiteKey } from "@/lib/captcha";
import { isHub } from "@/lib/hub";
import { legalPages } from "@/lib/legal";
import { SignIn } from "./auth-form";

export default async function SignInPage({
  searchParams,
}: PageProps<"/sign-in">) {
  // Settings are read when the page is served, not when it's built.
  await connection();
  const { mode, next, reset, deleted } = await searchParams;
  const joining = mode === "sign-up";
  return (
    <SignIn
      // Start again when "Get in" is pressed on the sign-up form.
      key={String(joining)}
      joining={joining}
      hub={isHub()}
      captchaKey={captchaSiteKey()}
      legal={legalPages()}
      next={typeof next === "string" ? next : undefined}
      message={
        reset === "done"
          ? "Your password is changed. Sign in with the new one."
          : deleted === "done"
            ? "Your account is deleted."
            : undefined
      }
    />
  );
}
