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

async function Account() {
  const user = await getUser();
  if (!user) return <Link href="/sign-in">Sign in</Link>;

  return (
    <form action={signOut} className="flex items-center gap-4">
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
      className={`${geist.variable} bg-white text-neutral-900 antialiased dark:bg-neutral-950 dark:text-neutral-100`}
    >
      <body className="mx-auto max-w-3xl px-4 font-sans">
        <header className="flex items-center justify-between py-6 text-sm">
          <nav className="flex items-center gap-4">
            <Link href="/" className="text-lg font-semibold">
              Kept<span className="text-accent">hive</span>
            </Link>
            <Link href="/categories">Categories</Link>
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
