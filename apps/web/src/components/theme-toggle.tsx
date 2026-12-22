"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@toolwright/ui";

export type Theme = "light" | "dark" | "system";
export const THEME_KEY = "tw-theme";
/** First-time visitors get the signature light paper look; dark and "match my system" are one click away. */
export const DEFAULT_THEME: Theme = "light";

/** The color of the browser's own bar on phones: `--background` of each theme in globals.css (checked by a test). */
export const BAR_COLORS = { light: "#f4f0e6", dark: "#12110d" } as const;

/** Plain source, because it also runs in the script below, before anything else has loaded. */
const PAINT = `function(d){document.documentElement.classList.toggle("dark",d);var m=document.querySelector('meta[name="theme-color"]');if(!m){m=document.createElement("meta");m.name="theme-color";document.head.appendChild(m);}m.content=d?"${BAR_COLORS.dark}":"${BAR_COLORS.light}";}`;

/** Runs before first paint (see layout.tsx) so there is no flash of the wrong theme. */
export const THEME_INIT_SCRIPT = `(function(){var p=${PAINT};var d=false;try{var t=localStorage.getItem("${THEME_KEY}")||"${DEFAULT_THEME}";d=t==="dark"||(t==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);}catch(e){}p(d);})();`;

function paint(dark: boolean): void {
  document.documentElement.classList.toggle("dark", dark);
  let bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!bar) {
    bar = document.createElement("meta");
    bar.name = "theme-color";
    document.head.appendChild(bar);
  }
  bar.content = dark ? BAR_COLORS.dark : BAR_COLORS.light;
}

export function applyTheme(theme: Theme): void {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  paint(dark);
}

function savedTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") return saved;
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_THEME;
}

/** Applies the saved choice. Only for a page that THEME_INIT_SCRIPT could not run on. */
export function applySavedTheme(): void {
  applyTheme(savedTheme());
}

const ORDER: Theme[] = ["light", "dark", "system"];
const LABELS: Record<Theme, string> = { light: "Light theme", dark: "Dark theme", system: "Match system theme" };
const ICONS = { light: Sun, dark: Moon, system: Monitor } as const;

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(DEFAULT_THEME);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setTheme(savedTheme());
    setMounted(true);
    // Another tab, or the page that shows what is stored, changed or deleted the choice.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== THEME_KEY) return;
      setTheme(savedTheme());
      applySavedTheme();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Follow the OS while in "system" mode.
  useEffect(() => {
    if (theme !== "system") return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [theme]);

  const next = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length] as Theme;
  const Icon = ICONS[theme];

  return (
    <Button
      variant="ghost"
      size="icon"
      className="tap-area"
      aria-label={mounted ? `${LABELS[theme]}. Switch to ${LABELS[next].toLowerCase()}` : "Change theme"}
      title={mounted ? LABELS[theme] : "Theme"}
      onClick={() => {
        setTheme(next);
        applyTheme(next);
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch {
          /* ignore */
        }
      }}
    >
      <Icon aria-hidden />
    </Button>
  );
}
