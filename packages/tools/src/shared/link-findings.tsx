import type { CheckedLink } from "@toolwright/core/link-signs";
import { CopyButton, cn } from "@toolwright/ui";

export const NO_LINK_SIGNS = "None of these signs were found. That does not mean the link is safe.";

/** A file or a sender decides how long an address is, so the middle of a very long one is left out on screen. */
const short = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 60)} … ${text.slice(-50)}` : text);

/**
 * Checked links as numbered rows: the domain that decides, large, then the whole address dimmed, then the signs with a
 * reason. Addresses are plain text, so nothing here can be clicked or opened.
 */
export function LinkFindings({ links, label }: { links: readonly CheckedLink[]; label: string }) {
  return (
    <ol aria-label={label} className="border-x border-t border-border">
      {links.map((link, i) => (
        <li key={i} className="flex gap-4 border-b border-border bg-card px-4 py-4">
          <span aria-hidden className="pt-1 font-mono text-sm text-muted-foreground">
            {String(i + 1).padStart(2, "0")}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                <p className="label-plate">Goes to</p>
                <p className="break-all font-display text-2xl font-bold leading-tight" data-testid="link-domain">
                  {short(link.parts.domain, 260)}
                </p>
              </div>
              <CopyButton text={link.defanged} label="Copy defanged" size="sm" variant="outline" />
            </div>
            <p className="break-all font-mono text-[13px] text-muted-foreground">
              {short(link.parts.before, 300)}
              <span className="font-bold text-foreground">{short(link.parts.domain, 260)}</span>
              {short(link.parts.after, 300)}
            </p>
            {link.visible ? (
              <p className="break-words text-sm">
                <span className="text-muted-foreground">The reader sees: </span>
                {link.visible}
              </p>
            ) : null}
            {link.ascii ? (
              <p className="break-all text-sm">
                <span className="text-muted-foreground">Computers see: </span>
                <span className="font-mono text-[13px]">{link.ascii}</span>
              </p>
            ) : null}
            {link.sharedHost ? <p className="text-sm text-muted-foreground">{link.sharedHost} gives addresses to everybody. The part in front of it says whose page this is.</p> : null}
            {link.signs.length ? (
              <ul className="flex flex-col gap-2">
                {link.signs.map((s) => (
                  <li key={s.id} className={cn("border-l-4 pl-3 text-sm", s.tone === "strong" ? "border-l-marker" : "border-dashed border-l-border")}>
                    <p className="break-words font-semibold">{s.title}</p>
                    <p className="break-words text-muted-foreground">{s.why}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm">{NO_LINK_SIGNS}</p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
