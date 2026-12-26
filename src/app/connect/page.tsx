import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connectingUser, readRequest } from "@/lib/connect";
import { ConnectForm } from "./connect-form";

export const metadata: Metadata = { title: "Connect an assistant" };

/** Where someone lets an assistant, such as ChatGPT, into their library. */
export default async function ConnectPage({
  searchParams,
}: PageProps<"/connect">) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(await searchParams))
    for (const one of [value ?? []].flat()) query.append(name, one);

  const request = await readRequest(query.toString());
  if (!request) redirect("/connect/error?error=expired");
  const signIn = `/connect/sign-in?${query}`;
  const signedIn = await connectingUser();
  if (!signedIn) redirect(signIn);

  return (
    <div className="py-6">
      <ConnectForm
        query={query.toString()}
        app={request.name}
        place={request.place}
        account={signedIn.user.email}
        needsPassword={signedIn.needsPassword}
        signIn={signIn}
      />
    </div>
  );
}
