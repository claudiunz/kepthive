import type { ReactNode } from "react";

// Summaries are written by AI from untrusted pages, so this renders only a safe
// subset of markdown: headings, lists, paragraphs, **bold**, *italic* and `code`.
// Links and images stay plain text, and nothing is ever parsed as HTML.

function inline(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|`[^`]+`)/g)
    .filter(Boolean)
    .map((part, i) => {
      const key = `${i}-${part}`;
      if (/^(\*\*|__).+\1$/.test(part))
        return <strong key={key}>{part.slice(2, -2)}</strong>;
      if (/^\*.+\*$/.test(part)) return <em key={key}>{part.slice(1, -1)}</em>;
      if (/^`.+`$/.test(part))
        return (
          <code
            key={key}
            className="rounded bg-stone-100 px-1 text-[0.9em] dark:bg-neutral-800"
          >
            {part.slice(1, -1)}
          </code>
        );
      return part;
    });
}

type Block =
  | { kind: "heading"; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "ul" | "ol"; items: string[] };

function blocks(markdown: string): Block[] {
  const out: Block[] = [];
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    const last = out.at(-1);
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    const numbered = line.match(/^\d+[.)]\s+(.*)$/);

    if (!line) out.push({ kind: "paragraph", text: "" });
    else if (heading) out.push({ kind: "heading", text: heading[1] });
    else if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      const text = (bullet ?? numbered)?.[1] ?? "";
      if (last?.kind === kind) last.items.push(text);
      else out.push({ kind, items: [text] });
    } else if (last?.kind === "paragraph" && last.text) last.text += ` ${line}`;
    else out.push({ kind: "paragraph", text: line });
  }
  return out.filter((b) => b.kind !== "paragraph" || b.text);
}

/** Renders a short markdown text, such as an AI summary. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="space-y-2">
      {blocks(children).map((b, i) => {
        const key = `${i}-${b.kind}`;
        if (b.kind === "heading")
          return (
            <p key={key} className="pt-1 font-semibold">
              {inline(b.text)}
            </p>
          );
        if (b.kind === "paragraph") return <p key={key}>{inline(b.text)}</p>;
        const List = b.kind;
        return (
          <List
            key={key}
            className={`space-y-1 pl-5 ${b.kind === "ul" ? "list-disc" : "list-decimal"} marker:text-stone-400`}
          >
            {b.items.map((item, j) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static text that never reorders, and items can repeat
              <li key={`${j}-${item}`}>{inline(item)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
