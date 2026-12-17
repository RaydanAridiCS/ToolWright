"use client";

/**
 * The list inside the search palette. It carries the whole catalogue (every tool's name, words and icon), so it is loaded
 * the first time search is opened and not with every page. The text box itself is in `command-palette.tsx`.
 */
import { useEffect, useMemo, useRef } from "react";
import { Command } from "cmdk";
import { ArrowLeftRight, BookOpen, FolderOpen, Home, Lightbulb, Star, History, ShieldCheck, HardDrive, LayoutGrid, Mail, X, type LucideIcon } from "lucide-react";
import { CATEGORIES, getTool, popularTools, searchPages, searchTools, type SearchPage, type ToolMeta } from "@toolwright/tools";
import { FAVORITES_KEY, RECENTS_KEY, clearList, useLocalList } from "../lib/local-list";
import { CONVERSION_PAGES, GUIDE_PAGES } from "../lib/search-pages";

interface Page {
  label: string;
  href: string;
  icon: LucideIcon;
  keywords: string;
}

const PAGES: Page[] = [
  { label: "Home", href: "/", icon: Home, keywords: "start main" },
  { label: "All tools", href: "/tools", icon: LayoutGrid, keywords: "browse list catalogue" },
  { label: "Request a tool", href: "/requests", icon: Lightbulb, keywords: "suggest idea vote feature" },
  { label: "How privacy works", href: "/privacy", icon: ShieldCheck, keywords: "security data trust verify" },
  { label: "Your data", href: "/your-data", icon: HardDrive, keywords: "storage stored delete clear erase export import move device cookies settings" },
  { label: "Contact", href: "/contact", icon: Mail, keywords: "report a problem bug broken help support email" },
  { label: "Contribute", href: "/contribute", icon: FolderOpen, keywords: "open source github add tool" },
];

// The highlighted row is "marked" with the lime highlighter; its text is forced to ink so it reads in both themes.
const itemClass =
  "flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm text-foreground outline-none data-[selected=true]:bg-marker data-[selected=true]:text-marker-foreground data-[selected=true]:[&_*]:text-marker-foreground";

function ToolItem({ tool, onSelect, hint }: { tool: ToolMeta; onSelect: () => void; hint?: LucideIcon }) {
  const Icon = tool.icon;
  const Hint = hint;
  return (
    <Command.Item value={tool.slug} onSelect={onSelect} className={itemClass}>
      <span className="flex size-8 shrink-0 items-center justify-center border border-foreground/40 text-foreground">
        <Icon aria-hidden className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{tool.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{tool.tagline}</span>
      </span>
      {Hint ? <Hint aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /> : null}
    </Command.Item>
  );
}

function PageGroup({ heading, icon: Icon, pages, go }: { heading: string; icon: LucideIcon; pages: readonly SearchPage[]; go: (href: string) => void }) {
  if (pages.length === 0) return null;
  return (
    <Command.Group heading={heading}>
      {pages.map((p) => (
        <Command.Item key={p.href} value={`page-${p.href}`} onSelect={() => go(p.href)} className={itemClass}>
          <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" /> <span className="min-w-0 flex-1">{p.title}</span>
        </Command.Item>
      ))}
    </Command.Group>
  );
}

export interface PaletteResultsProps {
  query: string;
  go: (href: string) => void;
  /** Enter was pressed before this list had loaded: open the first result, as it would have done. */
  enterPressed: boolean;
}

export function PaletteResults({ query, go, enterPressed }: PaletteResultsProps) {
  const favorites = useLocalList(FAVORITES_KEY);
  const recents = useLocalList(RECENTS_KEY);

  const results = useMemo(() => (query.trim() ? searchTools(query, 14) : null), [query]);
  const conversions = useMemo(() => searchPages(query, CONVERSION_PAGES, 3), [query]);
  const guides = useMemo(() => searchPages(query, GUIDE_PAGES, 4), [query]);
  const favoriteTools = useMemo(() => favorites.map((s) => getTool(s)).filter((t): t is ToolMeta => Boolean(t)).slice(0, 6), [favorites]);
  const recentTools = useMemo(() => recents.map((s) => getTool(s)).filter((t): t is ToolMeta => Boolean(t)).slice(0, 5), [recents]);
  const pageMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? PAGES.filter((p) => `${p.label} ${p.keywords}`.toLowerCase().includes(q)) : PAGES;
  }, [query]);
  const categoryMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? CATEGORIES.filter((c) => `${c.name} ${c.description}`.toLowerCase().includes(q)) : [];
  }, [query]);

  const early = useRef(enterPressed ? results?.[0]?.tool.slug : undefined);
  useEffect(() => {
    if (early.current) go(`/tools/${early.current}`);
    early.current = undefined;
  }, [go]);

  return (
    <>
      <Command.Empty className="px-4 py-10 text-center text-sm text-muted-foreground">
        No tools match &ldquo;{query}&rdquo;.{" "}
        <button type="button" className="font-medium text-primary underline" onClick={() => go("/requests")}>
          Request it
        </button>
      </Command.Empty>

      {results ? (
        results.length > 0 ? (
          <Command.Group heading="Tools">
            {results.map(({ tool }) => (
              <ToolItem key={tool.slug} tool={tool} onSelect={() => go(`/tools/${tool.slug}`)} />
            ))}
          </Command.Group>
        ) : null
      ) : (
        <>
          {favoriteTools.length > 0 ? (
            <Command.Group heading="Favorites">
              {favoriteTools.map((tool) => (
                <ToolItem key={tool.slug} tool={tool} hint={Star} onSelect={() => go(`/tools/${tool.slug}`)} />
              ))}
            </Command.Group>
          ) : null}
          {recentTools.length > 0 ? (
            <Command.Group heading="Recent">
              {recentTools.map((tool) => (
                <ToolItem key={tool.slug} tool={tool} hint={History} onSelect={() => go(`/tools/${tool.slug}`)} />
              ))}
              <Command.Item value="clear-recents" onSelect={() => clearList(RECENTS_KEY)} className={itemClass}>
                <X aria-hidden className="size-4 shrink-0 text-muted-foreground" /> Clear recently used tools
              </Command.Item>
            </Command.Group>
          ) : null}
          <Command.Group heading="Popular">
            {popularTools(6).map((tool) => (
              <ToolItem key={tool.slug} tool={tool} onSelect={() => go(`/tools/${tool.slug}`)} />
            ))}
          </Command.Group>
        </>
      )}

      <PageGroup heading="Conversions" icon={ArrowLeftRight} pages={conversions} go={go} />
      <PageGroup heading="Guides" icon={BookOpen} pages={guides} go={go} />

      {categoryMatches.length > 0 ? (
        <Command.Group heading="Categories">
          {categoryMatches.map((c) => (
            <Command.Item key={c.id} value={`category-${c.id}`} onSelect={() => go(`/category/${c.id}`)} className={itemClass}>
              <c.icon aria-hidden className="size-4 text-muted-foreground" /> {c.name}
            </Command.Item>
          ))}
        </Command.Group>
      ) : null}

      {pageMatches.length > 0 ? (
        <Command.Group heading="Pages">
          {pageMatches.map((p) => (
            <Command.Item key={p.href} value={`page-${p.href}`} onSelect={() => go(p.href)} className={itemClass}>
              <p.icon aria-hidden className="size-4 text-muted-foreground" /> {p.label}
            </Command.Item>
          ))}
        </Command.Group>
      ) : null}
    </>
  );
}
