"use client";

import { Component, lazy, Suspense, useEffect, useState, type ComponentType, type LazyExoticComponent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { registerToolNavigator } from "@toolwright/tools/handoff";
import { toolLoaders } from "@toolwright/tools/loaders";
import { Alert, Button, ReportLink } from "@toolwright/ui";
import { pushRecent } from "../lib/local-list";

function ToolSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Loading tool">
      <div className="skeleton h-24 w-full" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="skeleton h-72" />
        <div className="skeleton h-72" />
      </div>
    </div>
  );
}

class ToolErrorBoundary extends Component<{ children: ReactNode; slug: string }, { error: Error | null }> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidUpdate(prev: { slug: string }) {
    if (prev.slug !== this.props.slug && this.state.error) this.setState({ error: null });
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <Alert tone="error" title="This tool failed to load">
        <p>
          {navigator.onLine === false ? "You appear to be offline and this tool has not been saved for offline use yet. " : "Something went wrong while starting it. "}
          Reloading the page usually fixes it.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
            Reload
          </Button>
          {navigator.onLine === false ? null : <ReportLink error={this.state.error.message}>Report this problem</ReportLink>}
        </div>
      </Alert>
    );
  }
}

/** Settings a page passes to the tool it shows. The tool's own props type says which it takes. */
type ToolProps = Readonly<Record<string, string>>;

// One lazy component per tool, created once. Tools read the URL hash, localStorage and other browser-only APIs,
// so they render after mount. The page around them (title, description, FAQ) is still server-rendered for SEO.
const components = new Map<string, LazyExoticComponent<ComponentType<ToolProps>>>();

function componentFor(slug: string): LazyExoticComponent<ComponentType<ToolProps>> | null {
  const loader = toolLoaders[slug];
  if (!loader) return null;
  let component = components.get(slug);
  if (!component) {
    component = lazy(loader as () => Promise<{ default: ComponentType<ToolProps> }>);
    components.set(slug, component);
  }
  return component;
}

/**
 * `track={false}` keeps the tool out of the visitor's "recently used" list (used by the home page bench).
 * `toolProps` opens the tool with a setting already chosen (used by the /convert paper-size pages).
 */
export function ToolLoader({ slug, track = true, toolProps }: { slug: string; track?: boolean; toolProps?: ToolProps }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (track) pushRecent(slug);
  }, [slug, track]);
  // Lets "Continue with…" open the next tool by client-side navigation, so the handed-off file stays in memory.
  const router = useRouter();
  useEffect(() => {
    registerToolNavigator((href) => router.push(href));
    return () => registerToolNavigator(null);
  }, [router]);

  const Tool = componentFor(slug);
  if (!Tool) return <Alert tone="error">This tool could not be found.</Alert>;
  if (!mounted) return <ToolSkeleton />;
  return (
    <ToolErrorBoundary slug={slug}>
      <Suspense fallback={<ToolSkeleton />}>
        {/* Cached per slug at module level, so the component identity is stable across renders. */}
        {/* eslint-disable-next-line react-hooks/static-components */}
        <Tool {...toolProps} />
      </Suspense>
    </ToolErrorBoundary>
  );
}
