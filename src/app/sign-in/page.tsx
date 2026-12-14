import { connection } from "next/server";
import { Suspense } from "react";
import { captchaSiteKey } from "@/lib/captcha";
import { SignIn } from "./auth-form";

// The captcha key is read when the page is served, not when it's built.
async function Form() {
  await connection();
  return <SignIn captchaKey={captchaSiteKey()} />;
}

export default function SignInPage() {
  return (
    <Suspense>
      <Form />
    </Suspense>
  );
}
