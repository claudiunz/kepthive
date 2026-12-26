import { redirect } from "next/navigation";

/**
 * Better Auth sends people here to sign in first. It's the usual page, codes
 * included, and then on to the app's request.
 */
export async function GET(request: Request) {
  const next = `/connect${new URL(request.url).search}`;
  redirect(`/sign-in?next=${encodeURIComponent(next)}`);
}
