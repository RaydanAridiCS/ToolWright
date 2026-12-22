import { Captions } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "subtitle-converter",
  name: "Subtitle Converter and Shifter",
  tagline: "Convert SRT and WebVTT, move the times, and repair the lines.",
  description:
    "Turn SRT subtitles into WebVTT and back, or into plain text. Shift all times, or stretch them between two points when they drift. Find overlaps, empty lines and text that goes by too fast, and edit words and times in a list. Your subtitles stay on your device.",
  primaryKeyword: "subtitle converter",
  seoTitle: "Subtitle Converter: SRT to VTT, Shift Times",
  seoDescription:
    "Convert SRT to WebVTT and back, shift or stretch the times, fix overlaps and edit the text. Reads old Arabic files. Nothing is uploaded.",
  answer:
    "Subtitle Converter and Shifter turns SRT into WebVTT and back, or into plain text, moves all times by a number of seconds, and stretches them between two points when subtitles drift. It lists what a format cannot hold before it is left out. It runs in your browser, so nothing is uploaded.",
  category: "audio-video",
  keywords: ["subtitle converter", "srt to vtt", "vtt to srt", "shift subtitles", "subtitle sync", "subtitle editor online"],
  icon: Captions,
  howTo: [
    "Open or paste an SRT or WebVTT file. If the letters look wrong, choose the line that you can read.",
    "Under Move the times, shift everything by some seconds, or stretch between two subtitles.",
    "Under Check, set your limits, look at what was found, and use the buttons to repair it.",
    "Edit words and times in the list, then save as SRT, WebVTT or plain text.",
  ],
  faq: [
    {
      question: "My subtitles come two seconds late. What do I do?",
      answer: "Write -2 under Move the times and press Shift. A number without a minus makes them come later. If a subtitle would then start before zero, the page says so and does not cut it off by itself.",
    },
    {
      question: "They fit at the start and are wrong at the end. Why?",
      answer: "Often they were made for a version of the video that runs at another speed. Shifting does not help then. Choose Stretch between two points, pick one subtitle near the start and one near the end, and write the time at which each should start. All others move in the same measure.",
    },
    {
      question: "What is lost between WebVTT and SRT?",
      answer: "SRT has times, text, and bold, italic and underlined words. WebVTT can also hold places on the screen, colours, speaker names and notes. The page lists what will be left out before you save. Times and lines are kept in both directions.",
    },
    {
      question: "Why do I see strange letters in place of Arabic?",
      answer: "Older files do not say which letters they have. When a file is not UTF-8, the page shows the first lines in 13 older encodings, Arabic and Western European among them, and you choose the one that you can read. The download is always UTF-8.",
    },
    {
      question: "Which limits for reading speed are right?",
      answer: "There is no single answer, because platforms and teams set their own. The numbers at the start are only a place to begin. Look up the rules of the place where the video will be shown, and write them in.",
    },
    {
      question: "Can it make subtitles from a video, or burn them in?",
      answer: "No. It works with subtitle files only: SRT and WebVTT, up to 5 MB and 20,000 subtitles. It does not listen to a video, translate, or open other formats such as ASS.",
    },
  ],
  nextStep: { slug: "text-diff", text: "Want to see what you changed? Compare the old and the new file." },
  related: ["audio-trimmer", "text-to-speech", "video-to-gif", "text-diff", "find-and-replace"],
});
