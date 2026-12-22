import { Volume2 } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "text-to-speech",
  name: "Text-to-Speech",
  tagline: "Hear your text read aloud with any voice in your browser.",
  description:
    "Type or paste text and listen to it with your browser's voices. Adjust speed, pitch and volume, or try the sample. Toolwright does not receive or record your text, but a voice marked network may send it to an online speech service.",
  category: "audio-video",
  keywords: [
    "text to speech",
    "tts",
    "read text aloud",
    "text reader",
    "speech synthesis",
    "voice reader",
    "online text to speech",
    "free text to speech",
  ],
  icon: Volume2,
  popular: true,
  goodToKnow: [
    { label: "Voices", text: "Uses the speech voices of your browser and device, so the list varies. There is no audio file to download." },
    { label: "Network voices", text: "Your browser reports that voices marked network are not on your device, so it may send your text to an online service to speak it. The tool only shows that mark and cannot see what your browser sends." },
    { label: "Controls", text: "Speed from 0.1 to 10, pitch from 0 to 2 and volume from 0% to 100%, with pause, resume and stop." },
    { label: "Long text", text: "Text is spoken in chunks of up to 240 characters, split at sentence ends where possible. There is no cap on text length." },
    { label: "Share link", text: "Your text, voice and settings go into the page address when short enough, so a shared link carries your text." },
  ],
  uses: [
    "Proofread a draft by listening to it.",
    "Hear how a word or sentence is pronounced.",
    "Listen to a long text while doing something else.",
    "Try the different voices and languages your browser offers.",
  ],
  howTo: [
    "Paste or type the text you want to hear.",
    "Choose a voice and adjust speed, pitch and volume.",
    "Click Speak and listen.",
  ],
  faq: [
    {
      question: "Is my text uploaded or recorded?",
      answer:
        "Not by Toolwright, which never receives your text and makes no recording. Your browser does the speaking: with a voice marked 'network' it may send the text to the online service behind that voice. Choose a voice without that mark if the text is private.",
    },
    {
      question: "Why are some voices marked 'network'?",
      answer:
        "Your browser reports that those voices are not on your device. They can need a connection, and your browser may send the text to an online service to create the speech. The mark comes from the browser, and Toolwright cannot check it.",
    },
    {
      question: "Can I download the audio?",
      answer:
        "No. This tool is a preview for checking copy. Browsers do not expose the raw audio stream from speech synthesis.",
    },
    {
      question: "Can I adjust the voice speed and pitch?",
      answer:
        "Yes. Set speed from 0.1 to 10, pitch from 0 to 2 and volume from 0 to 100 percent, and pause, resume or stop playback while a passage is being read.",
    },
  ],
  primaryKeyword: "text to speech",
  seoTitle: "Text to Speech Online, Free",
  seoDescription:
    "Listen to text aloud with the voices of your browser. Choose a voice, speed, pitch and volume. Nothing is recorded, and there is no sign-up.",
  answer:
    "Text-to-Speech reads your text aloud with the voices your browser offers. Paste or type what you want to hear, pick a voice, and adjust speed, pitch and volume. Toolwright never receives your text, but a voice marked network may send it to an online speech service.",
  nextStep: { slug: "word-counter", text: "Check the length or reading time of your text first." },
  related: ["subtitle-converter", "word-counter", "readability-score", "markdown-preview"],
});
