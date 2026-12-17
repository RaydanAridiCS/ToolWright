import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "../../components/json-ld";
import { ProsePage } from "../../components/prose-page";
import { pageMetadata } from "../../lib/seo";
import { SITE } from "../../lib/site";
import { FILES_ITEMS, VALUE_ITEMS } from "../../lib/stored-data";
import { breadcrumbLd, webPageLd } from "../../lib/structured-data";

const DESCRIPTION = "Toolwright tools run entirely in your browser. Here is exactly what that means, what is stored, and how you can verify it yourself.";

export const metadata: Metadata = pageMetadata({ title: "How Toolwright Keeps Your Files Private", description: DESCRIPTION, path: "/privacy" });

export default function PrivacyPage() {
  return (
    <>
      <JsonLd
        data={[
          webPageLd({ name: "How privacy works", description: DESCRIPTION, path: "/privacy" }),
          breadcrumbLd([
            { name: "Home", path: "/" },
            { name: "Privacy", path: "/privacy" },
          ]),
        ]}
      />
      <ProsePage kicker="The privacy model" title="How privacy works" intro="“Your data never leaves your device” is easy to say. This page explains how it is true, what the few exceptions are, and how to check for yourself.">
      <h2>The short version</h2>
      <ul>
        <li>
          <strong>Tools run in your browser.</strong> When you format JSON, merge PDFs or compress an image, the work is done by JavaScript on your device. Your text and files are not sent anywhere.
        </li>
        <li>
          <strong>The browser enforces it.</strong> Our pages ship a Content Security Policy that only allows connections back to toolwright.com. A tool physically cannot send your input to another server.
        </li>
        <li>
          <strong>No accounts and no tracking scripts.</strong> We don&rsquo;t ask who you are, and there are no analytics, advertising or fingerprinting scripts on the site.
        </li>
        <li>
          <strong>It&rsquo;s open source.</strong> Everything described here is in{" "}
          <a href={SITE.repo} target="_blank" rel="noopener noreferrer">
            the public repository
          </a>
          , so you can read exactly what each tool does.
        </li>
      </ul>

      <h2 id="verify" className="scroll-mt-24">Verify it yourself in 60 seconds</h2>
      <ol>
        <li>
          Open any tool, for example the <Link href="/tools/json-formatter">JSON Formatter</Link>.
        </li>
        <li>
          Open your browser&rsquo;s developer tools (<code>F12</code>, or <code>Ctrl/Cmd + Shift + I</code>) and switch to the <strong>Network</strong> tab. Clear it.
        </li>
        <li>Paste some data, drop a file, and use the tool. Watch the Network tab: no requests are made with your data.</li>
        <li>
          For a stronger test, use a tool once, switch your device to airplane mode and use it again. It keeps working, because everything it needs is already on your device.
        </li>
      </ol>
      <p>
        We ran the same kind of check on other well-known PDF and image sites and published what we measured: <Link href="/guides/which-online-tools-upload-your-files">which online tools upload your files</Link>.
      </p>

      <h2>The Content Security Policy</h2>
      <p>
        Every response from this site includes a policy like the one below. <code>connect-src &#39;self&#39;</code> is the important part: the browser refuses any attempt by page code to talk to a third party.
      </p>
      <pre>
        <code>{`Content-Security-Policy:
  default-src 'self';
  connect-src 'self';
  img-src 'self' data: blob:;
  object-src 'none';
  frame-ancestors 'none'; …`}</code>
      </pre>

      <h2>What is stored on your device</h2>
      <p>
        These live only in your browser. Only the request board code is ever sent to us, together with what you do on that board (see below). You can look at all of it, delete it or move it to another device on <Link href="/your-data">Your data</Link>.
      </p>
      <ul data-testid="stored-items">
        {[...VALUE_ITEMS, ...FILES_ITEMS].map(({ id, name, purpose }) => (
          <li key={id}>
            <strong>{name}.</strong> {purpose}
          </li>
        ))}
      </ul>
      <p>
        The saved pages are in the browser&rsquo;s cache storage, the language files in its database (IndexedDB), and the rest in localStorage. Some tools also keep your input and settings in the page address after the <code>#</code>, so that you can share a link. The part of an address after <code>#</code> is never sent to a server.
      </p>

      <h2>What does leave your device</h2>
      <p>Being honest about the exceptions matters more than a perfect-sounding slogan:</p>
      <ul>
        <li>
          <strong>Loading the site.</strong> Like every website, the server that delivers our pages and scripts sees the request, and standard web-server logs may include your IP address and browser type. A content delivery network (Cloudflare) sits in front of the site to deliver pages and protect against abuse, so it also sees those HTTP requests. Tool input is not part of those requests.
        </li>
        <li>
          <strong>The tool request board.</strong> If you suggest or vote for an idea, we store the idea text you wrote and a one-way SHA-256 hash of your anonymous browser code to count votes and limit spam. We do not store your email, name or IP address in that data. Cloudflare may keep short-lived rate-limit counters by network address at the edge to protect the request board API from automated bursts.
        </li>
        <li>
          <strong>Problem reports you send.</strong> &ldquo;Report it&rdquo; under a tool opens a text that you can read and change. The page does not send it. It goes from your own mail app or GitHub account, only when you send it there, and holds only what you can see in it: the page, your browser and window size, and what you write. Nothing is taken from the tool or from the part of the address after <code>#</code>. An error message is added only if you tick the box for it, because it can contain a file name. An email also shows us the address you send it from, and Cloudflare forwards it to our inbox.
        </li>
        <li>
          <strong>Links you click.</strong> A few tools offer optional links to outside sites (for example, showing a photo&rsquo;s coordinates on OpenStreetMap). Nothing is sent unless you click them.
        </li>
        <li>
          <strong>Network voices in Text-to-Speech.</strong> <Link href="/tools/text-to-speech">Text-to-Speech</Link> asks your browser to speak. Some browsers offer voices that are not on your device, which the tool marks &ldquo;network&rdquo;, and your browser may send the text to the online service behind that voice. Our policy cannot stop that, because the browser does it and not the page. Toolwright never receives the text.
        </li>
      </ul>

      <h2>Limits worth knowing</h2>
      <ul>
        <li>
          <strong>Your device is the boundary.</strong> If your computer or a browser extension is compromised, no website can protect you. Browser extensions can read page content.
        </li>
        <li>
          <strong>Shared links contain your input.</strong> If you copy a share link, anyone who has it can see the data inside it. Share links are optional and only for you to send on purpose.
        </li>
        <li>
          <strong>Cryptographic tools are conveniences, not vaults.</strong> The password generator uses your browser&rsquo;s cryptographic random source, but you should still store passwords in a password manager.
        </li>
      </ul>

      <h2>Questions or concerns?</h2>
      <p>
        If you find something that doesn&rsquo;t match this page, please <Link href="/contact">tell us</Link>. Privacy bugs are treated as top priority, and there is a private way to report them.
      </p>
    </ProsePage>
    </>
  );
}
