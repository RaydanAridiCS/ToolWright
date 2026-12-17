import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/tools",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, onClick, ...rest }: { href: string; children: React.ReactNode; onClick?: () => void }) => (
    <a
      href={href}
      {...rest}
      onClick={(e) => {
        e.preventDefault(); // jsdom cannot navigate
        onClick?.();
      }}
    >
      {children}
    </a>
  ),
}));

import { CommandPalette, SearchButton } from "../src/components/command-palette";
import { MobileMenu } from "../src/components/mobile-menu";
import { BAR_COLORS, THEME_INIT_SCRIPT, THEME_KEY, applyTheme } from "../src/components/theme-toggle";
import { YourTools } from "../src/components/your-tools";
import { FAVORITES_KEY, RECENTS_KEY, clearList, pushRecent, toggleFavorite } from "../src/lib/local-list";

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.className = "";
  document.querySelector('meta[name="theme-color"]')?.remove();
  act(() => {
    clearList(FAVORITES_KEY);
    clearList(RECENTS_KEY);
  });
});

describe("MobileMenu", () => {
  const links = [
    { href: "/tools", label: "Tools" },
    { href: "/guides", label: "Guides" },
  ];

  it("closes when the link of the open page is tapped, and gives focus back to the button", async () => {
    render(<MobileMenu links={links} />);
    await userEvent.click(screen.getByRole("button", { name: "Open menu" }));
    // usePathname is "/tools" before and after this tap, so nothing but the tap can close the menu.
    await userEvent.click(screen.getByRole("link", { name: /Tools/ }));
    expect(screen.queryByRole("navigation", { name: "Mobile" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open menu" })).toHaveFocus();
  });

  it("moves focus into the menu when it opens and back when Escape closes it", async () => {
    render(<MobileMenu links={links} />);
    await userEvent.click(screen.getByRole("button", { name: "Open menu" }));
    expect(screen.getByRole("link", { name: /Tools/ })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("navigation", { name: "Mobile" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open menu" })).toHaveFocus();
  });
});

describe("recently used tools can be cleared", () => {
  it("on the home page, without touching the favorites", async () => {
    act(() => pushRecent("word-counter"));
    act(() => toggleFavorite("merge-pdf"));
    render(<YourTools />);
    expect(screen.getByRole("heading", { name: "Favorites" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear recently used tools" }));
    expect(screen.queryByText("Recently used")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Favorites" })).toBeInTheDocument();
    expect(window.localStorage.getItem(RECENTS_KEY)).toBe("[]");
  });

  it("shows no empty section once nothing is left", async () => {
    act(() => pushRecent("word-counter"));
    const { container } = render(<YourTools />);
    expect(screen.getByRole("heading", { name: "Recently used" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear recently used tools" }));
    expect(container).toBeEmptyDOMElement();
  });

  it("in the search palette", async () => {
    act(() => pushRecent("word-counter"));
    render(
      <>
        <SearchButton label="Open search" />
        <CommandPalette toolCount={1} />
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open search" }));
    await userEvent.click(await screen.findByRole("option", { name: "Clear recently used tools" }));
    await waitFor(() => expect(screen.queryByText("Recent")).not.toBeInTheDocument());
    expect(window.localStorage.getItem(RECENTS_KEY)).toBe("[]");
  });
});

describe("one name for starred tools", () => {
  it("is Favorites, never Saved or Your bench", () => {
    const dir = join(import.meta.dirname, "../src/components");
    const files = readdirSync(dir).filter((name) => name.endsWith(".tsx"));
    expect(files.length).toBeGreaterThan(15);
    for (const name of files) expect(readFileSync(join(dir, name), "utf8"), name).not.toMatch(/Your bench|>\s*Saved\s*<|Nothing saved yet/);
  });
});

describe("the color of the browser bar", () => {
  const bar = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;

  it("is set before the first paint, from the saved theme", () => {
    new Function(THEME_INIT_SCRIPT)();
    expect(bar()).toBe(BAR_COLORS.light);
    window.localStorage.setItem(THEME_KEY, "dark");
    new Function(THEME_INIT_SCRIPT)();
    expect(bar()).toBe(BAR_COLORS.dark);
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
  });

  it("follows the theme button", () => {
    applyTheme("dark");
    expect(bar()).toBe(BAR_COLORS.dark);
    applyTheme("light");
    expect(bar()).toBe(BAR_COLORS.light);
  });

  it("uses the page background of each theme", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/app/globals.css"), "utf8");
    const backgrounds = [...css.matchAll(/--background:\s*(#[0-9a-f]{6})/g)].map((m) => m[1]);
    expect(backgrounds.slice(0, 2)).toEqual([BAR_COLORS.light, BAR_COLORS.dark]);
  });
});
