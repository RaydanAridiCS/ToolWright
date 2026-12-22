"use client";

import { TransformTool, type BackgroundTransform } from "@toolwright/ui";
import { ContinueWithText } from "../../shared/continue-with-text";
import { NoTokenCount, TokenSavings } from "../../shared/token-savings";
import { doTextWork } from "../../shared/text-work";
import { useTextHandoff } from "../../shared/use-text-handoff";
import { transform } from "./work";

const SAMPLE = `<h1>Release notes</h1>
<p>Version <strong>2.0</strong> is out. Read the <a href="https://example.com/changelog">full changelog</a> or <em>skim</em> the list:</p>
<ul>
  <li>Faster start-up</li>
  <li>Smaller downloads
    <ul><li>Images are now <code>lazy</code></li></ul>
  </li>
</ul>
<table>
  <thead><tr><th>Plan</th><th align="right">Price</th></tr></thead>
  <tbody><tr><td>Free</td><td>$0</td></tr><tr><td>Team</td><td>$12</td></tr></tbody>
</table>
<pre><code class="language-bash">npm install toolwright</code></pre>`;

/** HTML is parsed by the browser, and a worker has no parser for it. So a long text is converted on the page. */
const background: BackgroundTransform = (input, options) => doTextWork({ transform }, input, options);

export default function Tool() {
  const carried = useTextHandoff("html-to-markdown");
  return (
    <TransformTool
      initialInput={carried?.text}
      acceptFile=".html,.htm,.txt"
      inputLabel="HTML"
      outputLabel="Markdown"
      outputFilename="document.md"
      outputMime="text/markdown"
      sample={SAMPLE}
      rows={16}
      options={[
        {
          type: "select",
          key: "bullet",
          label: "Bullet marker",
          default: "-",
          options: [
            { value: "-", label: "Dash (-)" },
            { value: "*", label: "Asterisk (*)" },
            { value: "+", label: "Plus (+)" },
          ],
        },
        { type: "toggle", key: "links", label: "Keep links", default: true },
        { type: "toggle", key: "images", label: "Keep images", default: true },
      ]}
      renderExtra={({ input, output, long }) => (
        <>
          {long ? <NoTokenCount /> : <TokenSavings before={input} after={output} beforeLabel="HTML" afterLabel="Markdown" />}
          <ContinueWithText from="html-to-markdown" text={long?.output ?? output} kind="markdown" />
        </>
      )}
      transform={transform}
      background={background}
      maxFileMB={20}
    />
  );
}
