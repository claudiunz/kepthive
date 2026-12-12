import type { Metadata } from "next";
import { Geist } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { getUser } from "@/lib/auth";
import { signOut } from "./actions";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Kepthive", template: "%s · Kepthive" },
  description: "The tools people actually kept.",
};

async function Account() {
  const user = await getUser();
  if (!user) return <Link href="/sign-in">Sign in</Link>;

  return (
    <form action={signOut} className="flex items-center gap-4">
      <Link href="/library">My library</Link>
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
          <Link href="/" className="text-lg font-semibold">
            Kept<span className="text-accent">hive</span>
          </Link>
          <Suspense>
            <Account />
          </Suspense>
        </header>
        <main className="pb-16">{children}</main>
      </body>
    </html>
  );
}
