import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <span className="stamp text-base">Not filed</span>
      <h1 className="mt-8 text-6xl tracking-[-0.03em]">Nothing kept here.</h1>
      <p className="mt-4 text-ink-2">
        This page isn't in any drawer. It may have moved, or never existed.
      </p>
      <Link href="/" className="button mt-8">
        Back to the commons
      </Link>
    </div>
  );
}
