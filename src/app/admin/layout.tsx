import { notFound } from "next/navigation";
import { NavLink } from "@/components/nav-link";
import { getUser, isAdmin, isModerator } from "@/lib/auth";

// Layouts aren't rendered again on every navigation, so each page and action
// checks this too.
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await getUser();
  if (!isModerator(user)) notFound();
  return (
    <>
      <nav className="mb-6 flex gap-6 border-b border-rule">
        <NavLink href="/admin/reports">Reported links</NavLink>
        <NavLink href="/admin/topics">Topics</NavLink>
        {isAdmin(user) && <NavLink href="/admin/ai">AI costs</NavLink>}
      </nav>
      {children}
    </>
  );
}
