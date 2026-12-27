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
  const { next, reset } = await searchParams;
  return (
    <SignIn
      hub={isHub()}
      captchaKey={captchaSiteKey()}
      legal={legalPages()}
      next={typeof next === "string" ? next : undefined}
      passwordChanged={reset === "done"}
    />
  );
}
