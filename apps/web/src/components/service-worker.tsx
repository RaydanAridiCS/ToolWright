"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** The pages that say they work offline, and the two that lead to them. */
const SAVED_PAGE = /^\/(?:$|tools(?:\/|$)|convert\/)/;
const SITE_FILE = /^\/(?:_next\/static|pdfjs|ocr|heic|fonts)\//;

const supported = () => process.env.NODE_ENV === "production" && "serviceWorker" in navigator;

/** The paths of this site's own scripts, styles and data files that the open page has used so far. */
function filesInUse(): string[] {
  const fromTags = [...document.querySelectorAll<HTMLScriptElement>("script[src]")].map((s) => s.src);
  const styles = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].map((l) => l.href);
  const loaded = performance.getEntriesByType("resource").map((entry) => entry.name);
  const paths = [...fromTags, ...styles, ...loaded]
    .map((href) => new URL(href, location.href))
    .filter((url) => url.origin === location.origin && SITE_FILE.test(url.pathname))
    .map((url) => url.pathname);
  return [...new Set(paths)];
}

/**
 * Registers the offline service worker in production builds, and asks it to save each tool page once it has loaded, with
 * the files it used. The worker only sees full page loads by itself, so a page opened by a link would not be saved.
 */
export function ServiceWorkerRegister() {
  const pathname = usePathname();

  useEffect(() => {
    if (!supported()) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        /* offline support is a bonus; ignore failures */
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  useEffect(() => {
    if (!supported() || !SAVED_PAGE.test(pathname)) return;
    let timer: number | undefined;
    let sent = "";
    let active = true;
    const save = async () => {
      const worker = (await navigator.serviceWorker.ready).active;
      if (!active || !worker) return;
      const files = filesInUse();
      const key = files.join("\n");
      if (key === sent) return;
      sent = key;
      worker.postMessage({ type: "save-page", path: pathname, files });
    };
    // Files that a tool loads later, when it is used, are added to its list the same way.
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void save(), 500);
    };
    // A new worker starts with empty caches, so the open page is saved again.
    const restart = () => {
      sent = "";
      schedule();
    };
    const observer = typeof PerformanceObserver === "undefined" ? null : new PerformanceObserver(schedule);
    observer?.observe({ type: "resource" });
    navigator.serviceWorker.addEventListener("controllerchange", restart);
    schedule();
    return () => {
      active = false;
      window.clearTimeout(timer);
      observer?.disconnect();
      navigator.serviceWorker.removeEventListener("controllerchange", restart);
    };
  }, [pathname]);

  return null;
}
