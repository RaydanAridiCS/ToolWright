import { Columns2 } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "combine-images",
  name: "Combine Images",
  tagline: "Join photos side by side, in a grid, or screenshots into one long picture.",
  description:
    "Put two or more pictures side by side, one below the other or in a grid, with the space, background and order you choose. For screenshots of one long page it can find the repeated part and leave it out. Everything happens on your device.",
  primaryKeyword: "combine images",
  seoTitle: "Combine Images Side by Side or in a Grid",
  seoDescription:
    "Put photos side by side, below each other or in a grid, or join screenshots into one long picture without the repeated parts. Free, with no upload.",
  answer:
    "To combine images, add two or more pictures and choose side by side, one below the other, or a grid. Set the order, space and background, check the final size, and save one PNG, JPEG or WebP. The pictures are joined in your browser and are not uploaded.",
  category: "image",
  keywords: ["combine images", "merge images", "join pictures", "photos side by side", "stitch screenshots", "long screenshot", "image grid", "collage", "put two photos together", "combine jpg", "merge png"],
  icon: Columns2,
  howTo: [
    "Drop two or more pictures and put them in order by dragging or with the arrow buttons.",
    "Choose side by side, one below the other or a grid, then the space between them and the background.",
    "Check the preview and the final size, choose PNG, JPEG or WebP, and save the result.",
  ],
  faq: [
    {
      question: "How do I put two photos side by side?",
      answer: "Add both photos and keep the layout on “Side by side”. They get the same height without being enlarged, so the taller one is made smaller. Set “Space between” if you want a line between them.",
    },
    {
      question: "How do I join screenshots into one long picture?",
      answer:
        "Choose “One below the other” and press “Find repeated parts”. It compares neighbors, shows where each pair would join, and removes the repeated rows when you turn that on. The screenshots need the same width and some rows in common.",
    },
    {
      question: "Are my pictures enlarged or made worse?",
      answer:
        "They are not enlarged unless you turn that on. To get the same height or width, larger pictures are made smaller; turn matching off to keep every pixel. PNG saves the result exactly, JPEG and WebP are saved at 92% quality.",
    },
    {
      question: "How large can the result be?",
      answer:
        "Up to 16,384 pixels a side and 100 million pixels in all, because some browsers cannot draw more. If your pictures need more than that, the tool says so before saving and offers the largest size that fits.",
    },
    {
      question: "Why does a photo from my phone show the right way up here?",
      answer: "Phones often save a photo sideways with a note about how to turn it. That turn is applied before the pictures are joined. The saved result has no camera, place or time data from the originals.",
    },
  ],
  nextStep: { slug: "image-compressor", text: "Is the combined picture too heavy to send? Compress it next." },
  related: ["images-to-pdf", "image-resizer", "image-crop", "hide-part-of-image", "image-compare", "watermark-image"],
});
