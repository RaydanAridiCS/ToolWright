/**
 * Shared in-memory hand-off mechanism ("Continue with…") used by both PDF and image/SVG tools.
 *
 * Files stay in a module variable for a single client-side navigation and are cleared as soon as
 * the receiving tool takes them (or when the tab reloads/closes). Nothing is written to the URL,
 * storage or network.
 */

export interface HandoffFile {
  name: string;
  mime: string;
  /** The content. A `File` or `Blob` is passed on as it is and not read, so its size does not matter here. The tool that takes it checks it. */
  bytes: Uint8Array | Blob;
}

export interface FileHandoffPayload {
  /** Slug of the target tool that should receive the files. */
  to: string;
  /** Optional slug of the tool that produced the files. */
  fromSlug: string | null;
  /** Optional display name of the tool that produced the files. */
  fromName: string | null;
  /** One or more files being passed to the next tool. */
  files: HandoffFile[];
}

export type ToolNavigate = (href: string) => void;

let pending: FileHandoffPayload | null = null;
let navigate: ToolNavigate | null = null;

/** Called once by the site with its router, so a hand-off keeps tab memory (no full reload). */
export function registerToolNavigator(fn: ToolNavigate | null): void {
  navigate = fn;
}

export function canHandOff(): boolean {
  return navigate !== null;
}

/** Opens a tool page without a full reload, so what is held in tab memory survives. False when there is no navigator. */
export function openTool(slug: string): boolean {
  if (!navigate) return false;
  navigate(`/tools/${slug}`);
  return true;
}

/** The slug of the tool page the visitor is on, or null outside /tools/<slug> (e.g. the home bench). */
export function currentToolSlug(): string | null {
  if (typeof window === "undefined") return null;
  const match = /^\/tools\/([a-z0-9-]+)\/?$/.exec(window.location.pathname);
  return match?.[1] ?? null;
}

/** Stores one or more files in tab memory for `to` and navigates there. */
export function handOffFiles(
  to: string,
  files: readonly HandoffFile[],
  source?: { fromSlug?: string | null; fromName?: string | null },
): boolean {
  if (!navigate || files.length === 0) return false;
  pending = {
    to,
    fromSlug: source?.fromSlug ?? currentToolSlug(),
    fromName: source?.fromName ?? null,
    files: [...files],
  };
  navigate(`/tools/${to}`);
  return true;
}

/** Takes the waiting hand-off if it is meant for `slug` (and satisfies `match`, if given). Can be taken only once. */
export function takeFileHandoff(
  slug: string,
  match?: (payload: FileHandoffPayload) => boolean,
): FileHandoffPayload | null {
  if (!pending || pending.to !== slug) return null;
  if (match && !match(pending)) return null;
  const taken = pending;
  pending = null;
  return taken;
}
