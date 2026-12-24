"use client";

import { useEffect, useRef } from "react";

/**
 * The bookmarklet: opens /save in a small window with the page's link, title
 * and any selected text. If the browser blocks the window, the tab itself
 * goes to /save.
 */
export function bookmarkletCode(origin: string) {
  // Encoded, so nothing in the address can end the string it's put in.
  const address = encodeURIComponent(`${origin}/save?`);
  const script = `(()=>{const q=new URLSearchParams({url:location.href,title:document.title,text:String(getSelection()).slice(0,2000)});const u=decodeURIComponent("${address}")+q;window.open(u,"kepthive","width=520,height=640")||(location.href=u)})()`;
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
