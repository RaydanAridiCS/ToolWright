import { expect, test, type Page } from "@playwright/test";

/** The smallest height and width of a control, in CSS pixels (docs/design-system.md, "Targets"). */
const MIN = 40;
const PAGES = ["/", "/tools", "/tools/json-formatter", "/tools/merge-pdf", "/tools/image-compressor"];

interface Target {
  name: string;
  width: number;
  height: number;
}

/**
 * The area that really answers a tap: from the middle of each control outwards until something else is hit. An invisible
 * larger area counts, and a part that is covered by a neighbour does not. Left out, with a reason:
 * - links that run along in a line of text, such as the numbered sources: their height is the height of the line (WCAG
 *   2.5.8 has the same exception);
 * - the skip link, which is off the screen until the keyboard reaches it.
 */
async function tapTargets(page: Page): Promise<{ small: Target[]; covered: string[]; measured: number }> {
  return page.evaluate((min) => {
    const small: { name: string; width: number; height: number }[] = [];
    const covered: string[] = [];
    let measured = 0;
    const nameOf = (el: HTMLElement) => `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 50) || el.id}"`;
    const blockOf = (node: Node) => {
      let at = node.parentElement!;
      while (getComputedStyle(at).display === "inline") at = at.parentElement!;
      return at;
    };
    const inSentence = (el: Element) => {
      if (el.tagName !== "A" || getComputedStyle(el).display !== "inline") return false;
      const block = blockOf(el);
      const texts = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const text = texts.currentNode;
        if (/\p{L}{2}/u.test(text.textContent ?? "") && !text.parentElement!.closest("a, button") && blockOf(text) === block) return true;
      }
      return false;
    };
    for (const el of document.querySelectorAll<HTMLElement>("a[href], button, select, textarea, input:not([type=hidden]), summary, [role=button]")) {
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.matches(":disabled")) continue;
      // A tick box or a hidden file input is operated through its label.
      const label = el instanceof HTMLInputElement && ["checkbox", "radio", "file"].includes(el.type) ? (el.labels?.[0] ?? el) : el;
      // The site scrolls smoothly, and a point that is still on its way cannot be tested.
      label.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const box = label.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1 || box.bottom <= 0 || el.matches('a[href="#main"]') || inSentence(el)) continue;
      const hits = (x: number, y: number) => {
        const top = document.elementFromPoint(x, y);
        return !!top && (label.contains(top) || el.contains(top) || top.closest("label")?.control === el);
      };
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      if (!hits(x, y)) {
        covered.push(nameOf(el));
        continue;
      }
      measured++;
      const reach = (dx: number, dy: number) => {
        let n = 0;
        while (n < 60 && hits(x + dx * (n + 1), y + dy * (n + 1))) n++;
        return n;
      };
      const width = Math.max(1, reach(-1, 0) + reach(1, 0) + 1);
      const height = Math.max(1, reach(0, -1) + reach(0, 1) + 1);
      if (width < min || height < min) small.push({ name: nameOf(el), width, height });
    }
    return { small, covered, measured };
  }, MIN);
}

for (const scheme of ["light", "dark"] as const) {
  for (const path of PAGES) {
    test(`${path} has no control smaller than ${MIN} px (${scheme})`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.addInitScript((theme) => localStorage.setItem("tw-theme", theme), scheme);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const { small, covered, measured } = await tapTargets(page);
      expect(small).toEqual([]);
      expect(covered, "controls with something on top of them").toEqual([]);
      expect(measured).toBeGreaterThan(20);
    });
  }
}
