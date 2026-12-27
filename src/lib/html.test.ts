import { expect, test } from "vitest";
import { tagsOf, textOf, titleOf, withoutComments } from "./html";
import { parseImportFile } from "./import-files";

test("reads the text of a page, without the parts around it", () => {
  const html = `<html><head><title>A &lt; B</title><style>p{}</style></head>
<body><NAV>Menu <a href="/">Home</a></NAV><!-- <p>old</p> -->
<p class="a">One <b>two</b></p><script>if (a < b) alert("x")</script>3 < 4</body>`;
  expect(textOf(html).replace(/\s+/g, " ").trim()).toBe("A &lt; B One two 3 4");
  expect(titleOf(html)).toBe("A &lt; B");
});

test("a part that never ends doesn't hide the rest", () => {
  expect(textOf("<nav>Menu <p>Text").replace(/\s+/g, " ").trim()).toBe(
    "Menu Text",
  );
  expect(titleOf("<title>Never ends")).toBeUndefined();
  expect(titleOf("No title")).toBeUndefined();
});

test("a part ends where a browser ends it", () => {
  expect(withoutComments("<!-- a --!>One<!-- b -->").trim()).toBe("One");
  const html = `<script>a</script >One<style>b</style\n x>Two`;
  expect(textOf(html).replace(/\s+/g, " ").trim()).toBe("One Two");
});

test("finds tags, but not in comments", () => {
  const html = `<!-- <meta name="a"> --><meta name="b" content="1 < 2"><META x>`;
  expect(tagsOf(withoutComments(html), /<meta\b/gi)).toEqual([
    `<meta name="b" content="1 < 2">`,
    "<META x>",
  ]);
});

// Each of these kept the server busy for minutes at the size a page can have.
const MB = 1_000_000;
test.each([
  "<!--",
  "<script>",
  "<title>",
  "<",
  "<meta ",
  "<link ",
  "<nav><!--",
  "<script></script",
])("a page of only %s is read at once", (part) => {
  const html = part.repeat(MB / part.length);
  const started = performance.now();
  textOf(html);
  titleOf(html);
  tagsOf(withoutComments(html), /<meta\b/gi);
  tagsOf(html, /<link\b/gi);
  expect(performance.now() - started).toBeLessThan(1500);
});

test.each(["<a>", "<a ", "<h2>", "<dl ", "<a href='https://a.com'>b"])(
  "a file of only %s is read at once",
  (part) => {
    const file = `<!doctype netscape-bookmark-file-1>${part.repeat(MB / part.length)}`;
    const started = performance.now();
    parseImportFile(file);
    expect(performance.now() - started).toBeLessThan(1500);
  },
);

test("still reads bookmarks, with tags inside a name", () => {
  const file = `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p>
<DT><H3 ADD_DATE="1">Recipes</H3><DL><p>
<DT><A HREF="https://a.com/x" ADD_DATE="1700000000">A <b>good</b> one</A>
<DD>My note
</DL><p></DL>`;
  expect(parseImportFile(file)?.links).toMatchObject([
    {
      url: "https://a.com/x",
      title: "A good one",
      folder: "Recipes",
      note: "My note",
    },
  ]);
});
