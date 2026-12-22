import { Scaling } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "image-resizer",
  name: "Image Resizer",
  tagline: "Resize images by pixels or percentage, in bulk.",
  description:
    "Resize photos to a maximum width and height, an exact size or a percentage, keeping the aspect ratio. Batch resize and download as a ZIP. Runs in your browser with no upload.",
  primaryKeyword: "resize image",
  seoTitle: "Resize Image Online: Pixels or Percent",
  seoDescription:
    "Resize photos to an exact size, a maximum width and height or a percentage, keeping the aspect ratio. Batch resize with no upload.",
  answer:
    "Image Resizer changes the dimensions of JPG, PNG and WebP images in your browser, by exact pixels, a maximum width and height or a percentage, keeping the aspect ratio. Batch resize and download a ZIP. Nothing is uploaded.",
  category: "image",
  keywords: ["image resizer", "resize image", "resize photo", "change image dimensions", "bulk resize", "scale image"],
  icon: Scaling,
  popular: true,
  goodToKnow: [
    { label: "Modes", text: "Fit within a maximum size (never enlarges), scale by a percentage from 1 to 500, or exact dimensions with an aspect-ratio lock that starts on. Exact dimensions can enlarge." },
    { label: "Defaults", text: "The resize preset starts at a maximum width of 1280 pixels and quality 90, and, with Keep original format, saves JPEG, PNG, WebP and AVIF inputs in their own format. Any other input, such as GIF or BMP, becomes PNG." },
    { label: "Limits", text: "Each file up to 200 MB, 100 million pixels and 16,384 pixels on a side. Several results can be downloaded together as a ZIP." },
    { label: "Naming", text: "Resized files get their new width and height added to the file name." },
  ],
  uses: [
    "Resize photos to a set width for a blog or web page.",
    "Scale an image down to 50% of its size.",
    "Set exact pixel dimensions for a profile picture or a form's requirement.",
    "Resize a batch of images and download them as one ZIP.",
  ],
  howTo: ["Drop one or more images.", "Choose a maximum size, an exact size or a percentage.", "Download the resized images."],
  faq: [
    { question: "How do I resize an image without losing quality?", answer: "Making an image smaller keeps it sharp, while making it bigger cannot add detail. Keep the aspect ratio locked and save to a lossless format such as PNG if you need to avoid extra compression." },
    { question: "Can I resize many images at once?", answer: "Yes. Drop several images, set the size once and download them together as a ZIP." },
    { question: "Are my images uploaded?", answer: "No. Resizing happens in your browser." },
    { question: "Will Fit within a maximum size stretch smaller images?", answer: "No. Fit mode scales larger images down to fit inside your maximum width and height without upscaling smaller ones. Use Exact dimensions or Scale by percentage if you want to enlarge an image." },
  ],
  nextStep: { slug: "image-compressor", text: "Next, shrink the file size with the Image Compressor." },
  related: ["image-compressor", "image-converter", "image-target-size", "gif-editor", "combine-images", "image-crop", "exif-remover", "watermark-image"],
});
