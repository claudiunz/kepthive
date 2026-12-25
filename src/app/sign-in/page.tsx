import { connection } from "next/server";
import { captchaSiteKey } from "@/lib/captcha";
import { SignIn } from "./auth-form";

export default async function SignInPage({
  searchParams,
}: PageProps<"/sign-in">) {
  // The captcha key is read when the page is served, not when it's built.
  await connection();
  const { next, reset } = await searchParams;
  return (
    <SignIn
      captchaKey={captchaSiteKey()}
      next={typeof next === "string" ? next : undefined}
      passwordChanged={reset === "done"}
    />
  );
}
