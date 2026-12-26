"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { MAX_TAGS, parseTags, suggestTags } from "@/lib/utils";

/**
 * Picks several of your tags, or new ones. The form gets them as one
 * comma-separated "tags" field, with whatever is still being typed.
 */
export function TagInput({
  id,
  value,
  suggestions,
  className = "",
}: {
  // For the label that names the box.
  id: string;
  value: string[];
  // The tags you already use, in the order to suggest them.
  suggestions: string[];
  className?: string;
}) {
  // Your changes to the value, until the form is sent.
  const [edited, setEdited] = useState<string[] | null>(null);
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  // The option the arrow keys are on; -1 is the text box itself.
  const [active, setActive] = useState(-1);
  const [announcement, setAnnouncement] = useState("");
  const box = useRef<HTMLInputElement>(null);

  const tags = edited ?? value;
  const full = tags.length >= MAX_TAGS;
  const matches = suggestTags(suggestions, tags, typed);
  const created = parseTags(typed).filter(
    (tag) => !tags.includes(tag) && !suggestions.includes(tag),
  );
  const options = [...matches, ...created];
  const expanded = open && !full && options.length > 0;

  // React resets a form after its action. By then the value is the saved one,
  // or what a failed save brought back.
  useEffect(() => {
    const form = box.current?.form;
    const reset = () => {
      setEdited(null);
      setTyped("");
      setOpen(false);
      setAnnouncement("");
    };
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);

  /** Adds the tags in a text, and leaves the rest in the box. */
  function add(text: string, rest = "") {
    const next = parseTags([...tags, text].join(","));
    const added = next.filter((tag) => !tags.includes(tag));
    setEdited(next);
    setTyped(next.length < MAX_TAGS ? rest : "");
    setActive(-1);
    if (added.length) setAnnouncement(`Added ${added.join(", ")}`);
  }

  function remove(tag: string) {
    setEdited(tags.filter((t) => t !== tag));
    setAnnouncement(`Removed ${tag}`);
    box.current?.focus();
  }

  function type(text: string) {
    setOpen(true);
    setActive(-1);
    // Phones don't report a comma as a key, and a pasted list has several.
    const comma = text.lastIndexOf(",");
    if (comma < 0) setTyped(text);
    else add(text.slice(0, comma), text.slice(comma + 1).trimStart());
  }

  function press(event: KeyboardEvent) {
    // 229: the key belongs to an input method, such as one for Japanese.
    if (event.keyCode === 229) return;
    if (event.key === "Enter") {
      // Enter would press the form's first button, which can be Remove.
      event.preventDefault();
      add(expanded && active >= 0 ? options[active] : typed);
    } else if (event.key === "Backspace" && !typed && tags.length) {
      remove(tags[tags.length - 1]);
    } else if (event.key === "Escape") {
      setOpen(false);
      setActive(-1);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const down = event.key === "ArrowDown";
      const last = options.length - 1;
      setOpen(true);
      if (down) setActive(active < last ? active + 1 : 0);
      else setActive(active > 0 ? active - 1 : last);
    }
  }

  return (
    <div className={`relative ${className}`}>
      <div className="input flex min-h-11 flex-wrap items-center gap-1.5 py-[7px] focus-within:shadow-[3px_3px_0_var(--kh-stamp)]">
        {tags.length > 0 && (
          <ul aria-label="Chosen tags" className="contents">
            {tags.map((tag) => (
              <li key={tag} className="pill max-w-full py-0 pr-0">
                <span className="truncate">#{tag}</span>
                <button
                  type="button"
                  onClick={() => remove(tag)}
                  aria-label={`Remove tag ${tag}`}
                  className="size-6 shrink-0 text-sm hover:text-stamp"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <input
          ref={box}
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? `${id}-list` : undefined}
          aria-activedescendant={
            expanded && active >= 0 ? `${id}-${active}` : undefined
          }
          autoComplete="off"
          autoCapitalize="none"
          readOnly={full}
          value={typed}
          placeholder={
            full
              ? `${MAX_TAGS} tags at most`
              : tags.length
                ? ""
                : "Pick or add tags"
          }
          onChange={(event) => type(event.target.value)}
          onKeyDown={press}
          onClick={() => setOpen(true)}
          onBlur={() => {
            setOpen(false);
            setActive(-1);
          }}
          className="min-w-24 flex-1 bg-transparent outline-none placeholder:text-ink-3"
        />
      </div>
      <input type="hidden" name="tags" value={[...tags, typed].join(",")} />
      {expanded && (
        <div
          id={`${id}-list`}
          role="listbox"
          aria-label="Your tags"
          className="absolute inset-x-0 top-full z-20 mt-1.5 border-[1.5px] border-ink bg-card text-sm"
        >
          {options.map((tag, i) => (
            <button
              key={tag}
              id={`${id}-${i}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={i === active}
              // Keeps the focus, and so the list, until the click arrives.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => add(tag)}
              className="block w-full truncate px-3 py-2.5 text-left hover:bg-honey-soft aria-selected:bg-honey-soft"
            >
              {i < matches.length ? `#${tag}` : `Add “${tag}”`}
            </button>
          ))}
        </div>
      )}
      <span role="status" className="sr-only">
        {announcement}
      </span>
    </div>
  );
}
