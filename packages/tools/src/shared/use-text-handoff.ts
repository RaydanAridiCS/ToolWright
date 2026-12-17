"use client";

import { useEffect, useRef, useState } from "react";
import { useShareableState, type ShareableState } from "@toolwright/ui";
import { takeText, type TextHandoff } from "./text-handoff";

/** The text another page handed to this tool, or null. Read once, after the tool has mounted. */
export function useTextHandoff(slug: string): TextHandoff | null {
  const [carried, setCarried] = useState<TextHandoff | null>(null);
  useEffect(() => {
    const taken = takeText(slug);
    if (taken) setCarried(taken);
  }, [slug]);
  return carried;
}

/**
 * `useShareableState` for a tool that can be given text. `place` says which fields the text goes into. A tool that was
 * given text does not mirror its state into the address: the visitor did not type it on this page, and it can be private.
 */
export function useTextState<T extends object>(slug: string, initial: T, place: (handoff: TextHandoff) => Partial<T>, options: { exclude?: readonly (keyof T)[] } = {}): ShareableState<T> {
  const carried = useTextHandoff(slug);
  const shared = useShareableState(initial, { ...options, enabled: carried === null });
  const { setState } = shared;
  const placeRef = useRef(place);
  useEffect(() => {
    if (carried) setState((s) => ({ ...s, ...placeRef.current(carried) }));
  }, [carried, setState]);
  return shared;
}
