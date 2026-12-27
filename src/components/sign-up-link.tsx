"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * What a visitor gets for a button that needs an account. It opens sign-up,
 * which comes back to this page, where they press the real button.
 */
export function SignUpLink({
  children,
  className,
}: {
  children: string;
  className: string;
}) {
  const here = encodeURIComponent(usePathname());
  return (
    <Link
      href={`/sign-in?mode=sign-up&next=${here}`}
      aria-label={`${children}: create an account first`}
      className={className}
    >
      {children}
    </Link>
  );
}
