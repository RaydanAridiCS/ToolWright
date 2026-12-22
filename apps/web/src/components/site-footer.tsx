import type { SVGProps } from "react";
import Link from "next/link";
import { Github, Instagram, Youtube } from "lucide-react";
import { categoriesWithCounts, tools } from "@toolwright/tools";
import { SITE } from "../lib/site";
import { Logo } from "./logo";
import { NetworkLedger } from "./network-ledger";
import { Ruler } from "./ruler";

const PROJECT_LINKS = [
  { href: "/guides", label: "Guides" },
  { href: "/compare", label: "Compare" },
  { href: "/changelog", label: "Changelog" },
  { href: "/about", label: "About" },
  { href: "/privacy", label: "How privacy works" },
  { href: "/your-data", label: "Your data" },
  { href: "/requests", label: "Request a tool" },
  { href: "/contribute", label: "Contribute" },
  { href: "/contact", label: "Contact" },
] as const;

/** lucide has no TikTok mark, so this one is drawn on the same 24px grid with the same 2px stroke. */
function TikTok(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M13 2v14a5 5 0 1 1-5-5" />
      <path d="M13 2a7 7 0 0 0 7 7" />
    </svg>
  );
}

const PROFILE_LINKS = [
  { href: SITE.repo, label: "GitHub", rel: "noopener noreferrer", Icon: Github },
  { href: SITE.social.youtube, label: "YouTube", rel: "me noopener noreferrer", Icon: Youtube },
  { href: SITE.social.instagram, label: "Instagram", rel: "me noopener noreferrer", Icon: Instagram },
  { href: SITE.social.tiktok, label: "TikTok", rel: "me noopener noreferrer", Icon: TikTok },
] as const;

const link = "hover:bg-marker hover:text-marker-foreground";

export function SiteFooter() {
  const categories = categoriesWithCounts();
  return (
    <footer className="mt-28 border-t border-foreground">
      <Ruler label={`${tools.length} tools`} className="-mt-px" />
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-14 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr]">
        <div className="max-w-md">
          <Logo />
          <ul aria-label="GitHub and social profiles" className="-ml-2.5 mt-3 flex">
            {PROFILE_LINKS.map(({ href, label, rel, Icon }) => (
              <li key={href}>
                <a href={href} target="_blank" rel={rel} aria-label={label} title={label} className={`inline-flex size-10 items-center justify-center ${link}`}>
                  <Icon aria-hidden className="size-5" />
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-5 font-display text-2xl font-bold leading-tight">Tools for ordinary jobs, kept honest.</p>
          <p className="mt-3 text-sm text-muted-foreground">Everything runs on your device. No accounts, no uploads, no tracking scripts. Open source under the {SITE.license} license.</p>
          <p className="mt-6">
            <NetworkLedger showSameOrigin />
          </p>
        </div>

        <nav aria-label="Tool categories">
          <h2 className="label-plate text-foreground">Catalogue</h2>
          <ul className="mt-4 flex flex-col text-sm">
            {categories.map((c) => (
              <li key={c.id} className="border-b border-border">
                <Link href={`/category/${c.id}`} className={`flex items-baseline justify-between py-2.5 ${link}`}>
                  {c.name}
                  <span className="font-mono text-xs text-muted-foreground">{String(c.count).padStart(2, "0")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Project">
          <h2 className="label-plate text-foreground">Project</h2>
          <ul className="mt-4 flex flex-col text-sm">
            {PROJECT_LINKS.map((l) => (
              <li key={l.href} className="border-b border-border">
                <Link href={l.href} className={`block py-2.5 ${link}`}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="border-t border-border">
        <p className="label-plate mx-auto max-w-7xl px-4 py-5 normal-case tracking-normal sm:px-6">
          © {new Date().getFullYear()} Toolwright. Developed and maintained by{" "}
          <a href={SITE.author.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-foreground underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground">
            {SITE.author.name}
          </a>
          .
        </p>
      </div>
    </footer>
  );
}
