import { SquareUserRound } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "passport-photo-maker",
  name: "Passport Photo Maker",
  tagline: "Crop a photo to an official size and print several on one sheet.",
  description:
    "Crop a photo of a face to the size an official page asks for, with lines that measure the head in millimeters. Save one photo at 300 or 600 dpi, or a sheet with cutting marks for 10 × 15 cm, A4 or Letter paper. The photo stays on your device.",
  primaryKeyword: "passport photo maker",
  seoTitle: "Passport Photo Maker: Right Size, Print Sheet",
  seoDescription:
    "Crop a photo in your browser to 35 × 45 mm, 2 × 2 inches or your own size, measure the head, and print a sheet with cutting marks. No upload.",
  answer:
    "This passport photo maker crops your photo to a size from an official page, such as 35 × 45 mm or 2 × 2 inches, and measures the head on the print. Save one photo or a sheet to print. It runs in your browser. The office that receives the photo decides whether it is accepted.",
  category: "image",
  keywords: ["passport photo maker", "passport photo size", "35x45 mm photo", "2x2 inch photo", "id photo", "visa photo size", "passport photo template", "print passport photos at home", "passport photo sheet", "biometric photo size"],
  icon: SquareUserRound,
  howTo: [
    "Choose the country and document, or type your own size, and open a photo with some space around the head.",
    "Drag the lines to the top of the head and the chin. The frame follows and shows the head height in millimeters.",
    "Save one photo at 300 or 600 dpi, or a sheet with cutting marks as PDF or JPEG, and print it at 100%.",
  ],
  goodToKnow: [
    { label: "Sizes", text: "Ten sizes, each read on the official page that is linked next to it, with the date. For any other document, type the size yourself." },
    { label: "Not checked", text: "Light, background, expression, glasses and the age of the photo. Read those rules on the official page." },
    { label: "What it changes", text: "Only the crop, the turn and the size in pixels. There is no smoothing and no new background." },
  ],
  faq: [
    {
      question: "Will my photo be accepted?",
      answer: "Only the office that receives it can say that. The tool gets the size and, where the official page gives numbers, the head height right. It cannot judge the light, the background or the expression.",
    },
    {
      question: "Why are Canada, France and Taiwan not in the list?",
      answer:
        "Their official pages, read on December 17, 2026, rule out a photo made this way. Canada wants it taken by a commercial photographer or studio, France by a licensed professional or in an approved booth, and Taiwan does not allow the size of the image to be changed before printing.",
    },
    {
      question: "How do I print the photos at the right size?",
      answer: "Print the PDF or JPEG sheet at 100%, often called “actual size”, on the paper you chose. “Fit to page” changes the size of every photo. Measure one with a ruler before you cut along the marks.",
    },
    {
      question: "Should I choose 300 or 600 dpi?",
      answer: "300 dpi is enough for most prints. Some pages ask for more: the Netherlands wants at least 400, so choose 600 there. The tool shows how many dpi your own photo has at that size, because a higher number adds no detail.",
    },
    {
      question: "Can I make the file smaller for an online form?",
      answer: "Yes. Choose JPEG, turn on “Keep the file under a size” and type the limit in kB. The quality goes down until the file fits, and the number of pixels stays the same.",
    },
    {
      question: "Is the photo of my face uploaded?",
      answer: "No. It is opened, cropped and saved by your own browser. The saved file does not contain the camera, place and time data of the original.",
    },
  ],
  nextStep: { slug: "image-target-size", text: "Does the form ask for another file size or format? Set an exact limit next." },
  related: ["image-crop", "image-target-size", "image-resizer", "heic-to-jpg", "exif-remover", "images-to-pdf"],
});
