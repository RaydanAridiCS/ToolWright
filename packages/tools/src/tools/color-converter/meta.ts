import { Pipette } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "color-converter",
  name: "Color Converter & Picker",
  tagline: "Convert between HEX, RGB, HSL, HSV, CMYK and OKLCH.",
  description:
    "Pick or type a color and get it in HEX, RGB, HSL, HSV, CMYK and OKLCH, ready to copy. Supports alpha, CSS color names and the browser eyedropper where available. Runs entirely on your device.",
  primaryKeyword: "color converter",
  seoTitle: "Color Converter: HEX, RGB, HSL, CMYK, OKLCH",
  seoDescription:
    "Convert colors between HEX, RGB, HSL, HSV, CMYK and OKLCH online. Pick a color, use the eyedropper and copy any value. Free, no upload.",
  answer:
    "Color Converter turns one color into HEX, RGB, HSL, HSV, CMYK and OKLCH values you can copy. Type a value or a CSS color name, pick a color, or use the browser eyedropper where it is available. Everything runs on your device.",
  category: "design",
  keywords: ["color converter", "hex to rgb", "rgb to hex", "hsl converter", "color picker", "oklch", "css colors"],
  icon: Pipette,
  popular: true,
  goodToKnow: [
    { label: "Input", text: "Reads HEX (3, 4, 6 or 8 digits), rgb(), rgba(), hsl(), hsla() and 33 named colours. It does not read hwb(), lab(), oklch() or color()." },
    { label: "Output", text: "Shows HEX, RGB, HSL, HSV, CMYK and OKLCH. Transparency is kept in the HEX, RGB, HSL and OKLCH values." },
    { label: "CMYK", text: "CMYK is a plain calculation from RGB with no colour profile, so it is not a press-ready conversion." },
    { label: "Screen picker", text: "The Pick from screen button appears only in browsers that provide the EyeDropper API." },
  ],
  uses: [
    "Convert a HEX brand colour to HSL to build lighter and darker shades.",
    "Get an rgba() or 8-digit HEX value that keeps transparency.",
    "Look up the OKLCH value of a colour for modern CSS.",
    "Pick a colour from the screen and copy it in another format.",
  ],
  howTo: ["Pick a color, or type a HEX, RGB, HSL or CSS color name.", "Read the same color in every format.", "Copy the value you need."],
  faq: [
    { question: "How do I convert HEX to RGB?", answer: "Type or paste the HEX code. The RGB value appears next to the other formats, ready to copy." },
    { question: "Does it support transparency?", answer: "Yes. It supports an alpha (opacity) value alongside the color." },
    { question: "What is OKLCH?", answer: "OKLCH is a CSS color notation made of lightness, chroma and hue. Colors with the same lightness look about equally light, which helps when you build palettes." },
    { question: "Why does Pick from screen not appear in my browser?", answer: "It uses the browser's EyeDropper API, which is available in Chromium-based desktop browsers such as Chrome and Edge, and is hidden in browsers that do not implement it." },
  ],
  nextStep: { slug: "contrast-checker", text: "Using this color for text? Check its contrast against the background." },
  related: ["contrast-checker", "palette-generator", "image-color-picker"],
});
