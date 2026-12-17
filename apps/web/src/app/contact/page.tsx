import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { buttonClasses, CopyButton, ReportLink } from "@toolwright/ui";
import { JsonLd } from "../../components/json-ld";
import { pageMetadata } from "../../lib/seo";
import { SITE } from "../../lib/site";
import { breadcrumbLd, webPageLd } from "../../lib/structured-data";

const DESCRIPTION = "Report a broken tool, suggest a new one, send a private security report or ask about work. You read every word of a report before you send it.";

export const metadata: Metadata = pageMetadata({ title: "Contact: Report a Problem or Suggest a Tool", description: DESCRIPTION, path: "/contact" });

const outside = { target: "_blank", rel: "noopener noreferrer" } as const;

function Reason({ number, title, children, action }: { number: number; title: string; children: ReactNode; action: ReactNode }) {
  return (
    <li className="flex items-baseline gap-5 border-b border-border py-6">
      <span aria-hidden className="label-plate w-6 shrink-0">
        {String(number).padStart(2, "0")}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
        <div className="mt-2 max-w-[62ch] leading-relaxed">{children}</div>
        <div className="mt-4 flex flex-wrap items-center gap-3">{action}</div>
      </div>
    </li>
  );
}

/** The address as text with a copy button, because a mail link does nothing on a device without a mail app. */
function Address({ email }: { email: string }) {
  return (
    <span className="flex flex-wrap items-center gap-3">
      <a href={`mailto:${email}`} className="font-mono text-sm underline underline-offset-4">
        {email}
      </a>
      <CopyButton text={email} aria-label={`Copy ${email}`} />
    </span>
  );
}

export default function ContactPage() {
  return (
    <>
      <JsonLd
        data={[
          webPageLd({ name: "Contact", description: DESCRIPTION, path: "/contact" }),
          breadcrumbLd([
            { name: "Home", path: "/" },
            { name: "Contact", path: "/contact" },
          ]),
        ]}
      />
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
        <header className="border-b-2 border-foreground pb-10">
          <h1 className="max-w-4xl font-display text-[clamp(2.8rem,7vw,5.8rem)] font-extrabold leading-[0.92] tracking-[-0.03em]">Contact</h1>
          <p className="mt-6 max-w-2xl text-xl leading-relaxed">Pick the reason that fits. Nothing on this page sends anything by itself.</p>
        </header>
        <ol className="max-w-3xl">
          <Reason
            number={1}
            title="Something is broken"
            action={
              <>
                <ReportLink className={buttonClasses("primary", "md", "no-underline")}>Report a problem</ReportLink>
                <Address email={SITE.email.support} />
              </>
            }
          >
            <p>
              Opens a report with the page and your browser already filled in. You read it, change it and send it from your own mail app or GitHub account. Reports on GitHub are public, so leave out private data.
            </p>
            <p className="mt-2 text-muted-foreground">For a problem with one tool, use the &ldquo;Report it&rdquo; line under that tool, so the report names it.</p>
          </Reason>
          <Reason
            number={2}
            title="A tool is missing"
            action={
              <Link href="/requests" className={buttonClasses("outline", "md", "no-underline")}>
                Open the request board
              </Link>
            }
          >
            <p>Add your idea to the request board, or vote for one that is already there. You do not need an account.</p>
          </Reason>
          <Reason
            number={3}
            title="A security or privacy problem"
            action={
              <a href={`${SITE.repo}/security/advisories/new`} {...outside} className={buttonClasses("outline", "md", "no-underline")}>
                Report it privately on GitHub
              </a>
            }
          >
            <p>Please do not post it in public. GitHub has a private form for this, which only the maintainers of the project can read. It needs a GitHub account.</p>
          </Reason>
          <Reason
            number={4}
            title="Work or anything else"
            action={<Address email={SITE.email.hello} />}
          >
            <p>
              Write an email. Toolwright is developed and maintained by{" "}
              <a href={SITE.author.url} {...outside} className="underline underline-offset-4">
                {SITE.author.name}
              </a>
              .
            </p>
          </Reason>
        </ol>
      </div>
    </>
  );
}
