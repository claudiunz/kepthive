import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ToolMeta } from "@/components/tool-meta";
import { STATUS_LABELS } from "@/lib/labels";
import { getTool } from "@/lib/tools";

type Props = PageProps<"/tools/[domain]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tool = await getTool((await params).domain);
  return tool ? { title: tool.name, description: tool.summary } : {};
}

async function ToolDetails({ params }: Pick<Props, "params">) {
  const tool = await getTool((await params).domain);
  if (!tool) notFound();

  const ratings = tool.reviews.flatMap((r) => r.rating ?? []);
  const average = ratings.length
    ? ratings.reduce((a, b) => a + b, 0) / ratings.length
    : null;

  return (
    <article>
      <header className="mb-8">
        <h1 className="text-2xl font-semibold">{tool.name}</h1>
        <p className="my-2">{tool.summary}</p>
        <ToolMeta {...tool} rating={average} reviews={tool.reviews.length} />
        <a
          href={tool.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="mt-3 inline-block text-sm underline"
        >
          {tool.domain}
        </a>
      </header>

      <h2 className="mb-3 font-medium">Reviews</h2>
      <ul className="space-y-3">
        {tool.reviews.map((review) => (
          <li key={review.id} className="card">
            <p className="muted">
              {review.author} · {STATUS_LABELS[review.status]}
              {review.rating && ` · ★ ${review.rating}`}
            </p>
            {review.note && <p className="mt-2 text-sm">{review.note}</p>}
          </li>
        ))}
      </ul>
    </article>
  );
}

export default function ToolPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <ToolDetails params={params} />
    </Suspense>
  );
}
