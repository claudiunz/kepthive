type Category = { slug: string; name: string };
export type CategoryTree = (Category & { children: Category[] })[];

const LABELS = ["Topic", "+ Topic", "+ Topic"];

/**
 * Up to 3 topics, the main one first, as plain selects named "topic". Empty
 * ones are ignored, so leaving them all empty lets the AI (or the item) decide.
 */
export function TopicPicker({
  categories,
  value = [],
  empty = "Topic",
}: {
  categories: CategoryTree;
  value?: string[];
  // What the first select says when nothing is picked.
  empty?: string;
}) {
  return LABELS.map((label, i) => (
    <select
      // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of 3
      key={i}
      name="topic"
      defaultValue={value[i] ?? ""}
      aria-label={i === 0 ? "Main topic" : `Topic ${i + 1}`}
      className="input w-auto max-w-48"
    >
      <option value="">{i === 0 ? empty : label}</option>
      {categories.map((c) => (
        <optgroup key={c.slug} label={c.name}>
          <option value={c.slug}>{c.name}</option>
          {c.children.map((child) => (
            <option key={child.slug} value={child.slug}>
              {child.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  ));
}
