import type { Metadata } from "next";
import { Geist } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { getUser, isModerator } from "@/lib/auth";
import { signOut } from "./actions";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

// Every page shows the signed-in user, so render per request and never query
// the database at build time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Kepthive", template: "%s · Kepthive" },
  description: "Everything you kept, in one hive.",
};

function Logo() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 text-accent" aria-hidden="true">
      <path
        d="M12 2.5 20.5 7.25v9.5L12 21.5l-8.5-4.75v-9.5Z"
        fill="currentColor"
      />
      <path
        d="M12 8.5 15 10.25v3.5L12 15.5l-3-1.75v-3.5Z"
        className="fill-stone-50 dark:fill-neutral-950"
      />
    </svg>
  );
}

async function Account() {
  const user = await getUser();
  if (!user)
    return (
      <Link href="/sign-in" className="button-outline py-1.5">
        Sign in
      </Link>
    );

  return (
    <form
      action={signOut}
      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-stone-600 dark:text-neutral-400"
    >
      <Link href="/library">Library</Link>
      <Link href="/notifications">Notifications</Link>
      <Link href="/settings">Settings</Link>
      {isModerator(user) && <Link href="/admin/categories">Admin</Link>}
      <button type="submit" className="muted">
        Sign out
      </button>
    </form>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geist.variable} bg-stone-50 text-stone-900 antialiased dark:bg-neutral-950 dark:text-neutral-100`}
    >
      <body className="mx-auto max-w-5xl px-4 font-sans">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-6 text-sm">
          <nav className="flex items-center gap-5">
            <Link
              href="/"
              className="flex items-center gap-2 text-lg font-semibold tracking-tight"
            >
              <Logo />
              <span>
                Kept<span className="text-accent">hive</span>
              </span>
            </Link>
            <Link
              href="/categories"
              className="text-stone-600 dark:text-neutral-400"
            >
              Categories
            </Link>
          </nav>
          <Suspense>
            <Account />
          </Suspense>
        </header>
        <main className="pb-16">{children}</main>
      </body>
    </html>
  );
}
