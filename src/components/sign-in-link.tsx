"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * What a visitor gets for a button that needs an account. It opens sign-in,
 * which comes back to this page, where they press the real button.
 */
export function SignInLink({
  children,
  className,
}: {
  children: string;
  className: string;
}) {
  const here = encodeURIComponent(usePathname());
  return (
    <Link
      href={`/sign-in?next=${here}`}
      aria-label={`${children}: sign in first`}
      className={className}
    >
      {children}
    </Link>
  );
}
