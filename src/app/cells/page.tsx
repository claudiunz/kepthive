import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { categoryTree } from "@/lib/categories";

export const metadata: Metadata = { title: "Cells" };

type Topic = Awaited<ReturnType<typeof categoryTree>>[number];

/** Most subtopics that fit in a hexagon. The topic's own page has them all. */
const MAX_SHOWN = 5;

/** One topic, as a cell of the honeycomb. */
function Cell({ topic, number }: { topic: Topic; number: number }) {
  const { children } = topic;
  // When some are left out, the last line says how many.
  const shown =
    children.length > MAX_SHOWN ? children.slice(0, MAX_SHOWN - 1) : children;
  const more = children.length - shown.length;
  return (
    <li>
      <svg viewBox="0 0 100 115.47" aria-hidden="true">
        <path d="M50 0 100 28.87V86.6L50 115.47 0 86.6V28.87Z" />
      </svg>
      <span className="label">Cell {String(number).padStart(2, "0")}</span>
      <Link href={`/c/${topic.slug}`} className="honeycomb-link">
        <span className="line-clamp-3">{topic.name}</span>
      </Link>
      {/* No room on a phone, where the topic's own page lists them. */}
      {shown.length > 0 && (
        <ul className="mt-3 hidden text-sm leading-6 text-ink-2 sm:block">
          {shown.map((child, i) => (
            <li key={child.id} className="inline">
              <Link
                href={`/c/${child.slug}`}
                className="whitespace-nowrap hover:text-ink hover:underline"
              >
                {child.name}
              </Link>
              {(i < shown.length - 1 || more > 0) && (
                <span className="dot"> </span>
              )}
            </li>
          ))}
          {more > 0 && (
            <li className="inline whitespace-nowrap">+ {more} more</li>
          )}
        </ul>
      )}
    </li>
  );
}

/** The top-level topics, each with its subtopics; "Other" goes last. */
async function Topics() {
  const tree = await categoryTree();
  const topics = [
    ...tree.filter((c) => c.slug !== "other"),
    ...tree.filter((c) => c.slug === "other"),
  ];
  return (
    <div className="mx-auto max-w-2xl lg:max-w-none">
      <ul className="honeycomb">
        {topics.map((topic, i) => (
          <Cell key={topic.id} topic={topic} number={i + 1} />
        ))}
      </ul>
    </div>
  );
}

export default function TopicsPage() {
  return (
    <div className="wide">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="label text-stamp">Browse the hive</p>
          <h1 className="mt-4 text-6xl tracking-[-0.035em] sm:text-7xl">
            Cells
          </h1>
          <p className="mt-4 max-w-xl text-ink-2">
            A cell is a topic. Everything bees share goes in one: open it to see
            what's inside, or follow it to see what's new first.
          </p>
        </div>
        <Link href="/cells/suggest" className="button-outline">
          + Suggest a cell
        </Link>
      </div>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Topics />
      </Suspense>
    </div>
  );
}
