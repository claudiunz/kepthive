import { Suspense } from "react";
import { LogoMark } from "@/components/logo";

export default function SignInLayout({ children }: LayoutProps<"/sign-in">) {
  return (
    <div className="wide grid items-center gap-12 lg:grid-cols-2">
      <section className="relative hidden overflow-hidden border-[1.5px] border-ink bg-[#17140f] p-12 text-[#f1ebdf] lg:block">
        <LogoMark className="size-14" />
        <h2 className="display mt-10 text-7xl leading-[0.92] tracking-[-0.03em]">
          Welcome back to <span className="text-honey">your shelves</span>.
        </h2>
        <p className="mt-6 max-w-md text-lg leading-relaxed text-[#bdb3a2]">
          Everything you kept, filed by project, and what the people and drawers
          you follow kept since your last visit.
        </p>
      </section>
      <div className="py-6">
        <Suspense>{children}</Suspense>
      </div>
    </div>
  );
}
