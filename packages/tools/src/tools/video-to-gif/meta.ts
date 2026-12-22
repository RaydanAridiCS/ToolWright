import { Clapperboard } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "video-to-gif",
  name: "Video to GIF",
  tagline: "Turn part of a video into an animated GIF.",
  description:
    "Pick a video your browser can play, choose the start and end, the width and the frame rate, and make an animated GIF. Frames are read with your browser's own video player, so the video is never uploaded, and the page tells you when a long or large clip had to be capped.",
  primaryKeyword: "video to gif",
  seoTitle: "Video to GIF Converter, No Upload, Free",
  seoDescription:
    "Turn part of a video into an animated GIF in your browser. Choose the start, end, width and frame rate. No upload and no watermark.",
  answer:
    "Video to GIF turns part of a video into an animated GIF in your browser. Choose the start and end, the width and the frame rate, and download the GIF. The video is never uploaded, and a GIF has no sound.",
  category: "audio-video",
  keywords: ["video to gif", "mp4 to gif", "convert video to gif", "make gif from video", "mov to gif", "webm to gif", "screen recording to gif", "clip to gif"],
  icon: Clapperboard,
  howTo: [
    "Drop a video file. The formats your browser can play are listed under the drop zone.",
    "Drag Start and End to choose the part you want, then set the width and the frame rate.",
    "Press Make GIF, check it, and download it, or send it to the GIF Editor to trim or shrink it.",
  ],
  faq: [
    {
      question: "Is my video uploaded?",
      answer: "No. The video is opened from a temporary address that exists only in this tab, played by your browser, and copied one frame at a time. The GIF is written in a background worker. Nothing is sent anywhere.",
    },
    {
      question: "Which video formats work?",
      answer: "Whatever your browser can play. MP4 (H.264) and WebM work in most browsers; MOV and other codecs depend on the browser and the computer. The page lists what this browser reports it can play, and if a file will not open it says so and lists them again.",
    },
    {
      question: "Why is my GIF so big?",
      answer: "A GIF stores every frame as a picture with at most 256 colours. A smaller width is the biggest saving, then a lower frame rate, a shorter clip and fewer colours. Keep Optimize on: it stores only what changes between frames.",
    },
    {
      question: "How long a clip can I make?",
      answer: "At most 300 frames and 30 million pixels in all (width times height times frames), from a video file of up to 500 MB. If a clip is too long, the frame rate is lowered, never below 5 per second, and then the end is cut. The page says exactly what was changed.",
    },
    {
      question: "How are the frames read, and why not WebCodecs?",
      answer: "The tool jumps your browser's video player to each moment and copies the picture it shows. It does not use WebCodecs, FFmpeg or any other decoder, so a frame can come from a moment very slightly before or after the exact time.",
    },
    {
      question: "Does the GIF have sound?",
      answer: "No. The GIF format cannot carry audio, so the sound is left out.",
    },
  ],
  nextStep: { slug: "gif-editor", text: "Made your GIF? Trim, resize or shrink it in the GIF Editor." },
  related: ["subtitle-converter", "gif-editor", "gif-maker", "apng-maker", "image-resizer"],
});
