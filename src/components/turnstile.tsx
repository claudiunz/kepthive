"use client";

import { useEffect, useRef } from "react";

// The Cloudflare Turnstile widget. It adds a "cf-turnstile-response" field to
// the form it's in. Usually invisible; sometimes asks for a click.

type Turnstile = {
  render: (el: HTMLElement, options: { sitekey: string }) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SCRIPT =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<Turnstile> | null = null;

function load() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject();
    script.onerror = () => {
      loading = null;
      reject(new Error("Turnstile didn't load"));
    };
    document.head.append(script);
  });
  return loading;
}

/** resetKey: change it (e.g. after an error) for a fresh token. */
export function TurnstileWidget({
  siteKey,
  resetKey,
}: {
  siteKey: string;
  resetKey?: unknown;
}) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<{ api: Turnstile; id: string } | null>(null);

  useEffect(() => {
    let gone = false;
    load()
      .then((api) => {
        if (gone || !box.current) return;
        widget.current = {
          api,
          id: api.render(box.current, { sitekey: siteKey }),
        };
      })
      .catch(() => {});
    return () => {
      gone = true;
      if (widget.current) widget.current.api.remove(widget.current.id);
      widget.current = null;
    };
  }, [siteKey]);

  // A token works once: after a failed try, get a new one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: resetKey is the trigger
  useEffect(() => {
    if (widget.current) widget.current.api.reset(widget.current.id);
  }, [resetKey]);

  return <div ref={box} className="min-h-[65px]" />;
}
