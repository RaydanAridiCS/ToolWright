import { ScanEye } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "ai-image-checker",
  name: "AI Image Label Checker",
  tagline: "Read the labels in a picture file that say whether AI made or edited it.",
  description:
    "Many AI image tools write a label into the file. This page reads the Content Credentials, the IPTC source type, the text image generators leave in a PNG and the software field, and says in plain words what each one tells you. The picture is read in your browser and never uploaded.",
  primaryKeyword: "ai image checker",
  seoTitle: "AI Image Checker: Read the Labels in a File",
  seoDescription:
    "See whether a picture file carries a label that says AI made or edited it: Content Credentials, IPTC and generator text. Read in your browser, no upload.",
  answer:
    "AI Image Label Checker is an AI image checker that reads the labels inside a JPEG, PNG or WebP file, such as Content Credentials, and tells you whether one of them says the picture was made or edited with AI. It does not guess from the picture, and a missing label proves nothing.",
  category: "image",
  keywords: [
    "ai image checker",
    "content credentials checker",
    "c2pa viewer",
    "was this image made with ai",
    "ai image metadata",
    "iptc digital source type",
    "stable diffusion png info",
    "ai generated image label",
  ],
  icon: ScanEye,
  howTo: [
    "Drop the picture file you were given. A screenshot or a converted copy may have lost its labels.",
    "Read the result: a label mentions AI, there are labels but none mentions AI, or there is no label.",
    "See under What each label says which tool wrote it and which steps it lists.",
    "Open the raw values if you need the exact text in the file.",
  ],
  goodToKnow: [
    { label: "What it reads", text: "Content Credentials (C2PA), the IPTC source type and AI fields in XMP, the XMP edit history, the software field, and the text that Stable Diffusion web UI, ComfyUI and InvokeAI write into a picture." },
    { label: "Signatures", text: "Content Credentials are signed, and this page does not check the signature. It tells you what the file says, and anyone can write a false label." },
    { label: "Watermarks", text: "An invisible watermark such as SynthID is part of the picture itself. This page cannot read it, so a picture can carry one and still show no label here." },
    { label: "Limits", text: "JPEG, PNG and WebP up to 200 MB, one at a time. HEIC, AVIF and GIF are not read. Content Credentials that are compressed or stored on another website cannot be opened, and the page says so." },
  ],
  uses: [
    "Check whether a picture you were sent says that AI made it, before you pass it on.",
    "See which steps an editor wrote into the history of a photo.",
    "Find the prompt and settings in a picture you generated yourself.",
    "Check that your own picture still carries its label after an export.",
  ],
  faq: [
    {
      question: "Does \"No label found\" mean the picture is a photo?",
      answer:
        "No. It only means that this file has no label this page can read. Many apps and websites remove labels when you send or save a picture, a screenshot has none, and some AI tools let you switch the label off.",
    },
    {
      question: "Can this page tell from the picture itself whether AI made it?",
      answer:
        "No, and it does not try. It reads what is written in the file next to the picture. Look for the source of the picture, an older copy and other photos of the same event if the answer matters.",
    },
    {
      question: "What are Content Credentials?",
      answer:
        "A signed note inside the file, also called C2PA. Cameras, editors and AI tools can write into it who or what made the picture and what was changed. This page shows those steps in order, oldest first.",
    },
    {
      question: "Can a label be wrong?",
      answer:
        "Yes. The fields are plain data that anyone can write, copy or delete. Content Credentials have a signature that shows whether they were changed, but checking it needs a list of trusted certificates, and this page does not do that.",
    },
    {
      question: "Is my picture uploaded?",
      answer: "No. The file is opened in this page and read on your device. It is gone when you close or reload the tab.",
    },
  ],
  nextStep: { slug: "exif-remover", text: "Do you want to share the picture without these notes? Remove the metadata." },
  related: ["exif-viewer", "exif-remover", "hidden-character-finder", "image-compressor"],
});
