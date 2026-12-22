import { useEffect, useState, type RefObject } from "react";

/**
 * For the items of a list with one for every page or file, which can be thousands. The browser skips drawing the ones that
 * are far from the screen. They stay in the page for search, keyboards and screen readers. Add the size of an item next
 * to it.
 */
export const LONG_LIST_ITEM = "[content-visibility:auto] [overflow-clip-margin:0.5rem]";

const waiting = new WeakMap<Element, () => void>();
let watcher: IntersectionObserver | null = null;

/** Calls `onNear` once, when the element comes near the screen. All rows share one observer, because there can be thousands. */
function watch(element: Element, onNear: () => void): () => void {
  const stop = () => {
    waiting.delete(element);
    watcher?.unobserve(element);
  };
  watcher ??= new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) if (isIntersecting) waiting.get(target)?.();
    },
    { rootMargin: "300px" },
  );
  waiting.set(element, () => {
    stop();
    onNear();
  });
  watcher.observe(element);
  return stop;
}

/**
 * Whether an element has been near the screen. Pictures and icons wait for it: drawn for every page of a long PDF, they
 * take more memory than the rest of the page. Buttons and texts must not wait, so that keyboards, screen readers and the
 * browser's search find them.
 */
export function useNear(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (!near && ref.current) return watch(ref.current, () => setNear(true));
  }, [near, ref]);
  return near;
}

/**
 * How many items of a long list to put into the page: `step` at once and the same again after every pause, so that the
 * page answers in between. Use it in a component that goes away with its list, because it only counts up.
 */
export function useStepByStep(total: number, step: number): number {
  const [count, setCount] = useState(step);
  useEffect(() => {
    if (count >= total) return;
    const next = setTimeout(() => setCount(count + step));
    return () => clearTimeout(next);
  }, [count, total, step]);
  return Math.min(count, total);
}
