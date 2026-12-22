"use client";

import { useEffect, useState, useSyncExternalStore, type HTMLAttributes } from "react";

/** The page on which the visitor last did something. What a page shows when it opens is its text, not news. */
let usedPage: string | null = null;

if (typeof document !== "undefined") {
  const remember = () => {
    usedPage = location.pathname;
  };
  for (const type of ["click", "keydown", "input", "change", "drop", "paste"]) document.addEventListener(type, remember, { capture: true, passive: true });
}

/** Long enough for a screen reader to notice the empty region before the text enters it. */
export const REGION_FIRST_MS = 150;

const never = () => () => {};

/**
 * Text that a screen reader announces once, as a whole, when it appears and when it changes. A region that enters the
 * page together with its text is often not announced. So, when it appears after the visitor did something, the text is
 * visible at once but hidden from assistive technology for a moment, and then enters a region that already exists.
 * Wrap the sentence that matters, not a whole panel with buttons and lists.
 */
export function LiveRegion({ as: Tag = "div", children, ...props }: HTMLAttributes<HTMLElement> & { as?: "div" | "p" | "span" }) {
  const hydrating = useSyncExternalStore(never, () => false, () => true);
  const [settled, setSettled] = useState(() => hydrating || usedPage !== location.pathname);
  useEffect(() => {
    if (settled) return;
    const timer = setTimeout(() => setSettled(true), REGION_FIRST_MS);
    return () => clearTimeout(timer);
  }, [settled]);
  return (
    <Tag aria-live="polite" aria-atomic="true" {...props}>
      {settled ? (
        children
      ) : (
        <span aria-hidden="true" className="contents">
          {children}
        </span>
      )}
    </Tag>
  );
}
