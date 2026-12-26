import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getUser } from "@/lib/auth";
import { confirmsEmail } from "@/lib/profile";
import { DetailsForm, EmailForm, PasswordForm } from "./profile-forms";

export const metadata: Metadata = { title: "Profile" };

async function Profile({
  searchParams,
}: Pick<PageProps<"/profile">, "searchParams">) {
  const user = await getUser();
  if (!user) redirect("/sign-in?next=/profile");
  const { password } = await searchParams;

  return (
    <div className="space-y-6">
      <section className="card space-y-3">
        <h2 className="font-medium">Name and username</h2>
        <p className="muted">
          Your bee account's name in the hive. Everyone sees these next to what
          you share.
          {user.username && (
            <>
              {" "}
              Other bees can follow you on your public page,{" "}
              <Link href={`/hive/${user.username}`} className="underline">
                /hive/{user.username}
              </Link>
              .
            </>
          )}
        </p>
        <DetailsForm
          name={user.name}
          username={user.displayUsername ?? user.username ?? ""}
        />
      </section>
      <section className="card space-y-3">
        <h2 className="font-medium">Email</h2>
        <p className="muted">
          Your email is <span className="break-all">{user.email}</span>. Only
          you see it.
          {confirmsEmail() &&
            " We'll send a link to the new one, and it changes once you open that."}
        </p>
        <EmailForm />
      </section>
      <section className="card space-y-3">
        <h2 className="font-medium">Password</h2>
        <p className="muted">
          Changing it signs out your other devices. API keys keep working:
          revoke those you no longer use in{" "}
          <Link href="/settings" className="underline">
            Settings
          </Link>
          , where you also find two-factor sign-in.
        </p>
        <PasswordForm changed={password === "changed"} />
      </section>
    </div>
  );
}

export default function ProfilePage({ searchParams }: PageProps<"/profile">) {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Profile</h1>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Profile searchParams={searchParams} />
      </Suspense>
    </>
  );
}
