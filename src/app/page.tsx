import Link from "next/link";
import { Suspense } from "react";
import { ToolMeta } from "@/components/tool-meta";
import { searchTools } from "@/lib/tools";

async function Explore({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const tools = await searchTools(query || undefined);

  return (
    <>
      <form className="mb-6">
        <input
          name="q"
          type="search"
          defaultValue={query}
          placeholder="Search tools, e.g. video editing"
          className="input"
        />
      </form>

      {tools.length === 0 && <p className="muted">No reviewed tools yet.</p>}

      <ul className="space-y-3">
        {tools.map((tool) => (
          <li key={tool.id}>
            <Link
              href={`/tools/${tool.domain}`}
              className="card block hover:border-neutral-400"
            >
              <h2 className="font-medium">{tool.name}</h2>
              <p className="my-1 text-sm">{tool.summary}</p>
              <ToolMeta {...tool} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <>
      <section className="py-8">
        <h1 className="text-3xl font-semibold">
          The tools people actually kept.
        </h1>
        <p className="muted mt-2">
          AI tools for coding, marketing and more, saved and reviewed by real
          people.
        </p>
      </section>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Explore searchParams={searchParams} />
      </Suspense>
    </>
  );
}
