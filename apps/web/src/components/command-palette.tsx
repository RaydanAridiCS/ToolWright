"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { CornerDownLeft, Search } from "lucide-react";
import { Kbd } from "@toolwright/ui";
import type { PaletteResultsProps } from "./palette-results";

export const OPEN_PALETTE_EVENT = "tw:open-palette";

const headingClass = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-muted-foreground";

/** The catalogue is most of what search needs, so it is loaded when search is opened (or about to be), once per visit. */
const loadResults = () => import("./palette-results");
/** Starts the download as soon as someone reaches for the search button. A failure shows when the palette is open. */
const warmUp = () => void loadResults().catch(() => undefined);

export function CommandPalette({ toolCount }: { toolCount: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [Results, setResults] = useState<ComponentType<PaletteResultsProps> | null>(null);
  const [failed, setFailed] = useState(false);
  const enterPressed = useRef(false);

  const toggle = useCallback((next?: boolean) => {
    setOpen((current) => (typeof next === "boolean" ? next : !current));
    setQuery("");
    enterPressed.current = false;
  }, []);

  const load = useCallback(() => {
    setFailed(false);
    loadResults().then(
      (m) => setResults(() => m.PaletteResults),
      () => setFailed(true),
    );
  }, []);
  useEffect(() => {
    if (open && !Results) load();
  }, [open, Results, load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        toggle();
      } else if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        toggle(true);
      }
    };
    const onOpen = () => toggle(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, [toggle]);

  const go = useCallback(
    (href: string) => {
      toggle(false);
      router.push(href);
    },
    [router, toggle],
  );

  return (
    <Command.Dialog
      open={open}
      onOpenChange={(next) => toggle(next)}
      label="Search tools"
      shouldFilter={false}
      loop
      overlayClassName="fixed inset-0 z-50 bg-foreground/40"
      contentClassName="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden border border-foreground bg-card text-card-foreground shadow-2xl"
    >
      <div className="flex items-center gap-3 border-b border-foreground px-4">
        <Search aria-hidden className="size-4 shrink-0 text-foreground" />
        <Command.Input
          value={query}
          onValueChange={setQuery}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !Results) enterPressed.current = true;
          }}
          placeholder={`Search ${toolCount} tools…`}
          className="h-14 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <Kbd>Esc</Kbd>
      </div>
      <Command.List className={`max-h-[min(26rem,60vh)] overflow-y-auto p-2 ${headingClass}`}>
        {Results ? (
          <Results query={query} go={go} enterPressed={enterPressed.current} />
        ) : (
          <div role="status" className="px-4 py-10 text-center text-sm text-muted-foreground">
            {failed ? (
              <>
                The list of tools could not be loaded. Check your connection.{" "}
                <button type="button" className="font-medium text-primary underline" onClick={load}>
                  Try again
                </button>
              </>
            ) : (
              "Loading the list of tools…"
            )}
          </div>
        )}
      </Command.List>
      <div className="label-plate flex items-center justify-between border-t border-foreground bg-muted px-4 py-2">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> to move
        </span>
        <span className="flex items-center gap-1.5">
          <CornerDownLeft aria-hidden className="size-3" /> to open
        </span>
      </div>
    </Command.Dialog>
  );
}

/**
 * Opens the palette. Buttons with visible text are named by that text; icon-only buttons pass `label`.
 * (An aria-label that differs from the visible text would break "Label in Name", WCAG 2.5.3.)
 */
export function SearchButton({ className, children, label }: { className?: string; children?: React.ReactNode; label?: string }) {
  return (
    <button type="button" className={className} onPointerEnter={warmUp} onFocus={warmUp} onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))} aria-label={label} aria-keyshortcuts="Control+K Meta+K">
      {children}
    </button>
  );
}
