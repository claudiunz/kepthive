// Downloads as one Markdown file, for people to read and for any AI, also one
// on their own computer.

export const day = (date: Date) => date.toISOString().slice(0, 10);

/** One thing in the file. Details and text it doesn't have are left out. */
export function section(
  title: string,
  added: Date,
  details: Record<string, string | null | undefined>,
  texts: (string | null | undefined | false)[],
) {
  const list = Object.entries({ ...details, Added: day(added) })
    .filter(([, value]) => value)
    .map(([name, value]) => `- ${name}: ${value}`)
    .join("\n");
  // On one line, or the heading would end early.
  const heading = `## ${title.replace(/\s+/g, " ").trim()}`;
  return [heading, list, ...texts].filter(Boolean).join("\n\n");
}

/** The file, as a response the browser downloads. */
export function download(name: string, title: string, sections: string[]) {
  const intro = `# ${title}\n\nDownloaded ${day(new Date())}. Entries: ${sections.length}, newest first.`;
  return new Response(`${[intro, ...sections].join("\n\n---\n\n")}\n`, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.md"`,
      "Cache-Control": "no-store",
    },
  });
}
