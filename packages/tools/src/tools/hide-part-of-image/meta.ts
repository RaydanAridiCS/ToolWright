import { SquareDashed } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "hide-part-of-image",
  name: "Hide Parts of an Image",
  tagline: "Cover names, numbers or faces in a picture before you share it, without an upload.",
  description:
    "Draw solid covers over the parts of a screenshot or photo that nobody should see, or turn faces into large pixels. The covered pixels are replaced in the saved file, the camera and location data are left out, and the picture never leaves your device.",
  primaryKeyword: "redact image",
  seoTitle: "Redact Image: Cover Text, Numbers or Faces",
  seoDescription:
    "Cover names, account numbers or faces in a screenshot or photo. The pixels are replaced in the saved file, location data is left out, and nothing is uploaded.",
  answer:
    "To redact an image, draw covers over its private parts: a solid color for text, or large pixels for faces. The covered pixels are replaced in the saved PNG or JPEG. It runs in your browser, and it does not look for faces by itself.",
  category: "image",
  keywords: ["redact image", "black out text in image", "censor image", "hide text in screenshot", "cover face in photo", "pixelate face", "pixelate image", "hide number plate", "redact screenshot", "hide part of picture"],
  icon: SquareDashed,
  howTo: [
    "Drop a JPG, PNG or WebP picture, or several with the same layout.",
    "Drag across each part to cover it, or let text recognition list the lines and turn on the ones to cover.",
    "Choose PNG or JPEG, save, and look over the result before you share it.",
  ],
  faq: [
    {
      question: "Can somebody remove the cover and see what was under it?",
      answer:
        "Not from the saved file. A solid cover replaces the pixels with one color before the file is written, and the file has no layers. The original picture on your device is not changed, so make sure you share the new file.",
    },
    {
      question: "Why should I not pixelate text?",
      answer:
        "Letters and digits have few possible shapes, so a pixelated word can sometimes be worked out by trying them one by one. A solid color leaves nothing to work with. Large pixels suit faces and backgrounds.",
    },
    {
      question: "Does it find faces or number plates for me?",
      answer:
        "No. There is no automatic search for faces or plates, so you draw those covers yourself. On request it finds lines of text in English and Arabic with text recognition on your device, which can miss some.",
    },
    {
      question: "What happens to the location and camera data in my photo?",
      answer: "It is left out. The saved picture is drawn new, so the position, time and camera details stored in the original are not copied. The file name is kept, with “-covered” added, so rename it if it says too much.",
    },
    {
      question: "Can I cover the same place in several screenshots?",
      answer: "Yes. Add up to 30 pictures and the same covers are used on each one, saved together as a ZIP. If a picture has another size, the covers go to the same share of its width and height, so check it with Next picture.",
    },
    {
      question: "Can I use it without a mouse?",
      answer: "Yes. Use “Add cover” and type its position and size, or focus a cover and move it with the arrow keys. Shift with the arrows changes its size and Delete removes it.",
    },
  ],
  nextStep: { slug: "exif-remover", text: "Only want the location data gone? Remove EXIF without changing the picture." },
  related: ["exif-remover", "image-crop", "redact-pdf", "image-compressor", "watermark-image", "image-to-text"],
});
