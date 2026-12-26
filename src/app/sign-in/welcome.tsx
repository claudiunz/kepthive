import { LogoMark } from "@/components/logo";

/**
 * A sign-in form with a welcome beside it.
 * hub: whether the hive is here. Your own copy has only your honey.
 * joining: they're new, so say what Kepthive is instead of "welcome back".
 */
export function Welcome({
  hub,
  joining = false,
  children,
}: {
  hub: boolean;
  joining?: boolean;
  children: React.ReactNode;
}) {
  const place = hub ? "the hive" : joining ? "Kepthive" : "your honey";
  return (
    <div className="wide grid items-center gap-12 lg:grid-cols-2">
      <section className="relative hidden overflow-hidden border-[1.5px] border-ink bg-[#17140f] p-12 text-[#f1ebdf] lg:block">
        <LogoMark className="size-14" />
        <h2 className="display mt-10 text-7xl leading-[0.92] tracking-[-0.03em]">
          {joining ? "Join" : "Welcome back to"}{" "}
          <span className="text-honey">{place}</span>.
        </h2>
        <p className="mt-6 max-w-md text-lg leading-relaxed text-[#bdb3a2]">
          {joining
            ? "Kepthive keeps the links, posts and notes you want to find again. They're private until you share them, and you can follow what others share."
            : "Everything you saved, sorted into jars, and what's new from the bees and cells you follow."}
        </p>
      </section>
      <div className="py-6">{children}</div>
    </div>
  );
}
