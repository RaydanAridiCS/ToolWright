import { Workflow } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "mermaid-editor",
  name: "Mermaid Diagram Editor",
  tagline: "Write Mermaid text, see the diagram, download it as SVG or PNG.",
  description:
    "Turn Mermaid text into flowcharts, sequence, class, state, ER, Gantt, pie, journey, git, mind map, timeline and more. See it update as you type, change the theme and background, then download SVG or PNG or share a link. Drawn in your browser with scripts disabled; nothing is uploaded.",
  primaryKeyword: "mermaid live editor",
  seoTitle: "Mermaid Live Editor: Diagrams as SVG or PNG",
  seoDescription:
    "Write Mermaid text and see flowcharts, sequence, class, ER and Gantt diagrams update live. Download SVG or PNG. Free, in your browser.",
  answer:
    "Mermaid Diagram Editor is a live editor that turns Mermaid text into flowcharts, sequence, class, state, ER, Gantt, pie, journey, git, mind map and timeline diagrams. Download SVG or PNG or share a link. It is drawn in your browser with scripts disabled.",
  category: "developer",
  keywords: ["mermaid editor", "mermaid live editor", "mermaid diagram", "mermaid to png", "mermaid to svg", "flowchart maker", "sequence diagram generator", "diagram as code"],
  icon: Workflow,
  popular: true,
  goodToKnow: [
    { label: "Input", text: "Typed or pasted text of up to 50,000 characters that starts with one of 21 recognised diagram types. A front-matter title and %% comment lines are ignored." },
    { label: "Export", text: "Download SVG, or PNG at 1x, 2x (the default) or 3x. A PNG over 16 million pixels is scaled down with a warning." },
    { label: "Look", text: "Four themes (default, neutral, forest and dark) and a white, dark or transparent background for the export." },
    { label: "Safety", text: "Mermaid 12.2.0 runs in strict security mode, and the diagram is shown as an image." },
    { label: "Errors", text: "A diagram that fails to draw keeps the last good picture and shows the error." },
  ],
  uses: [
    "Draw a flowchart or sequence diagram for documentation.",
    "Export an SVG diagram for a README or slide.",
    "Prototype an entity-relationship diagram in text.",
    "Paste a diagram from docs to see why it does not draw.",
  ],
  howTo: [
    "Pick an example, or write your own Mermaid text on the left.",
    "The diagram redraws as you type. If there is a mistake, the error names the line and the last good diagram stays visible.",
    "Choose a theme and background, then download SVG or PNG, copy the SVG, or copy the page link to share the diagram.",
  ],
  faq: [
    {
      question: "Is my diagram uploaded?",
      answer: "No. Mermaid runs in your browser, loaded from this site, and the diagram is drawn on your device. The text is kept in the link's fragment (after the #), which browsers never send to a server, so only people you give the link to can see it.",
    },
    {
      question: "Can diagram text run code or load things from the internet?",
      answer: "No. The library runs in its strict security mode, so click handlers and script links in diagram text are disabled. The result is shown as a picture, which cannot run scripts, and the site's security policy blocks connections to other sites anyway.",
    },
    {
      question: "Which diagram types work?",
      answer: "Everything in the Mermaid version included here: flowcharts, sequence, class, state, entity relationship, Gantt, pie, user journey, git graph, mind map, timeline, quadrant, C4, XY charts, Sankey, block, architecture, packet, kanban and requirement diagrams. Some of the newer types are still marked beta by the Mermaid project.",
    },
    {
      question: "Why do labels look slightly different from other Mermaid tools?",
      answer: "Labels are drawn as plain SVG text rather than HTML. That keeps the SVG and PNG you download identical to the preview and avoids blank PNGs in some browsers, but it means some HTML inside labels and math typesetting are not shown.",
    },
    {
      question: "What is the size limit?",
      answer: "50,000 characters of diagram text, which is Mermaid's own limit, and PNGs are capped at about 16 megapixels so the browser can draw them. Very large diagrams can be slow to lay out.",
    },
  ],
  nextStep: { slug: "svg-editor", text: "Exported an SVG? Edit and tidy it in the SVG Editor." },
  related: ["markdown-preview", "svg-to-png", "json-formatter", "text-diff", "regex-tester"],
});
