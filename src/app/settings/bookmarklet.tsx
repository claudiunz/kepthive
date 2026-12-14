"use client";

import { useEffect, useRef } from "react";

const UNSAFE_JS_CHAR_MAP: Record<string, string> = {
  "<": "\\u003C",
  ">": "\\u003E",
  "/": "\\u002F",
  "\\": "\\\\",
  "\b": "\\b",
  "\f": "\\f",
  "\n": "\\n",
  "\r": "\\r",
  "\t": "\\t",
  "\0": "\\0",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029",
};

function escapeUnsafeJsChars(value: string) {
  return value.replace(/[<>/\\\b\f\n\r\t\0\u2028\u2029]/g, (ch) => UNSAFE_JS_CHAR_MAP[ch]);
}

/**
 * The bookmarklet: opens /save in a small window with the page's link, title
 * and any selected text. If the browser blocks the window, the tab itself
 * goes to /save.
 */
export function bookmarkletCode(origin: string) {
  const safeOrigin = escapeUnsafeJsChars(JSON.stringify(origin));
  const script = `(()=>{const q=new URLSearchParams({url:location.href,title:document.title,text:String(getSelection()).slice(0,2000)});const u=new URL("/save",${safeOrigin});u.search=q.toString();window.open(u.toString(),"kepthive","width=520,height=640")||(location.href=u.toString())})()`;
  return `javascript:${encodeURIComponent(script)}`;
}

export function Bookmarklet({ origin }: { origin: string }) {
  const link = useRef<HTMLAnchorElement>(null);

  // React refuses javascript: links in href, so set it on the element.
  useEffect(() => {
    link.current?.setAttribute("href", bookmarkletCode(origin));
  }, [origin]);

  return (
    // biome-ignore lint/a11y/useValidAnchor: a bookmarklet is dragged to the bookmarks bar; its href is set above.
    <a
      ref={link}
      className="button inline-block cursor-grab"
      title="Drag me to your bookmarks bar"
    >
      Save to Kepthive
    </a>
  );
}
