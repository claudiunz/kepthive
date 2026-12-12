import type { Tool } from "@/db/schema";

type Props = Pick<Tool, "category" | "pricing"> & {
  rating?: string | number | null;
  reviews?: number;
};

/** "coding · freemium · ★ 4.5 · 3 reviews" */
export function ToolMeta({ category, pricing, rating, reviews }: Props) {
  const parts: string[] = [category, pricing];
  if (rating) parts.push(`★ ${Number(rating).toFixed(1)}`);
  if (reviews) parts.push(reviews === 1 ? "1 review" : `${reviews} reviews`);

  return <p className="muted">{parts.join(" · ")}</p>;
}
