import type { Metadata } from "next";
import { Gloock, IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { ConfirmEmail } from "@/components/confirm-email";
import { LogoMark } from "@/components/logo";
import { NavLink } from "@/components/nav-link";
import { getUser, isModerator } from "@/lib/auth";
import { mustConfirm } from "@/lib/email-confirmation";
import { legalPages } from "@/lib/legal";
import { countReports } from "@/lib/reports";
import { signOut } from "./actions";
import "./globals.css";

const gloock = Gloock({
  variable: "--font-gloock",
  weight: "400",
  subsets: ["latin"],
});
const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
});
const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  weight: ["400", "500"],
  subsets: ["latin"],
});

// Every page shows the signed-in user, so render per request and never query
// the database at build time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Kepthive", template: "%s · Kepthive" },
  description: "What people actually kept.",
};

/** For moderators, with how many reported links are waiting. */
async function AdminLink() {
  const waiting = await countReports();
  return <NavLink href="/admin">Admin{waiting > 0 && ` ${waiting}`}</NavLink>;
}

async function Account() {
  const user = await getUser();
  if (!user)
    return (
      <div className="flex items-center gap-3">
        <Link
          href="/sign-in"
          aria-label="Get in: sign in"
          className="button-outline py-2"
        >
          Get in
        </Link>
      </div>
    );

  return (
    <form
      action={signOut}
      className="flex flex-wrap items-center gap-x-4 gap-y-2"
    >
      {isModerator(user) && <AdminLink />}
      <NavLink href="/notifications">Notifications</NavLink>
      <NavLink href="/profile">Profile</NavLink>
      <NavLink href="/settings">Settings</NavLink>
      <button
        type="submit"
        aria-label="Fly out: sign out"
        className="button-outline py-2"
      >
        Fly out
      </button>
    </form>
  );
}

/** Asks to confirm the email, on every page until it is. */
async function Unconfirmed() {
  const user = await getUser();
  return user && mustConfirm(user) && <ConfirmEmail email={user.email} />;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  const { terms, privacy } = legalPages();
  return (
    <html
      lang="en"
      className={`${gloock.variable} ${plexSans.variable} ${plexMono.variable} antialiased`}
    >
      <body className="flex min-h-dvh flex-col font-sans">
        <header className="border-b-[1.5px] border-ink">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5">
              <LogoMark />
              <span className="font-serif text-[28px] leading-none tracking-[-0.01em]">
                kepthive
              </span>
            </Link>
            <nav className="order-last flex w-full gap-6 overflow-x-auto sm:order-none sm:w-auto">
              <NavLink href="/">Hive</NavLink>
              <NavLink href="/cells">Cells</NavLink>
              <NavLink href="/honey">Honey</NavLink>
              <NavLink href="/nectar">Nectar</NavLink>
            </nav>
            <Suspense>
              <Account />
            </Suspense>
          </div>
        </header>
        <Suspense>
          <Unconfirmed />
        </Suspense>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-10 pb-20 sm:px-6">
          {children}
        </main>
        <footer className="border-t border-rule">
          <div className="label mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 py-5 sm:px-6">
            <span>Kepthive · open source · self-hostable</span>
            <span>Your honey is private until you share it</span>
            {(terms || privacy) && (
              <span className="flex gap-4">
                {terms && (
                  <a href={terms} className="hover:text-ink">
                    Terms
                  </a>
                )}
                {privacy && (
                  <a href={privacy} className="hover:text-ink">
                    Privacy
                  </a>
                )}
              </span>
            )}
          </div>
        </footer>
      </body>
    </html>
  );
}
