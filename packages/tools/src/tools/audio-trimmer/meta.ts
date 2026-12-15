import { AudioWaveform } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "audio-trimmer",
  name: "Audio Trimmer & WAV Converter",
  tagline: "Cut audio clips, add fades and save to uncompressed WAV in your browser.",
  description:
    "Trim audio recordings, adjust gain or fade-in and fade-out, convert channels or sample rate, and export an uncompressed WAV file. Decoded in your browser; files never leave your device.",
  primaryKeyword: "audio trimmer",
  seoTitle: "Audio Trimmer & WAV Converter, No Upload",
  seoDescription:
    "Trim audio clips, add fades, and convert any browser-playable sound file to uncompressed WAV on your device. No upload or sign-up.",
  answer:
    "Audio Trimmer & WAV Converter cuts any audio file your browser can decode and saves a 16-bit or 24-bit PCM WAV file in your tab. Nothing is uploaded; MP3 output is omitted because open-source MP3 encoders use LGPL.",
  category: "text",
  keywords: [
    "audio trimmer",
    "trim audio online",
    "cut audio",
    "wav converter",
    "mp3 to wav",
    "m4a to wav",
    "ogg to wav",
    "audio cutter no upload",
  ],
  icon: AudioWaveform,
  howTo: [
    "Drop an audio file (MP3, WAV, M4A, OGG, FLAC or WebM) that your browser can play.",
    "Move Start and End on the waveform controls, and set fades, gain, channels, sample rate or bit depth.",
    "Click Export WAV to build the clip on your device, listen to the result and download the .wav file.",
  ],
  goodToKnow: [
    { label: "Output format", text: "Saves uncompressed 16-bit or 24-bit PCM WAV. MP3 export is omitted because open-source MP3 encoders such as LAME use LGPL." },
    { label: "Input formats", text: "Opens whatever your browser's Web Audio decoder supports, typically MP3, WAV, OGG, WebM, AAC/M4A and FLAC." },
    { label: "Limits", text: "Input files up to 200 MB and exported WAV buffers up to 256 MB so long uncompressed tracks do not crash the tab." },
  ],
  uses: [
    "Cut silence from the start or end of a voice memo or podcast clip.",
    "Convert an MP3, M4A or OGG recording into uncompressed 16-bit or 24-bit WAV.",
    "Add a quick fade-in and fade-out to a sound effect or sample.",
    "Downmix a stereo recording to mono or resample to 16 kHz for speech tools.",
  ],
  faq: [
    {
      question: "Is my audio file uploaded to a server?",
      answer:
        "No. Your browser decodes the file in memory with the Web Audio API, trims and mixes the raw samples in this tab, and writes the WAV header and bytes locally.",
    },
    {
      question: "Why does the tool export WAV instead of MP3?",
      answer:
        "Open-source MP3 encoders in JavaScript and WebAssembly are based on LAME, which is LGPL-licensed rather than MIT-compatible. Writing uncompressed PCM WAV needs zero third-party encoders and keeps every byte lossless.",
    },
    {
      question: "Why is the exported WAV file larger than my MP3 or M4A?",
      answer:
        "MP3 and M4A are compressed formats, whereas PCM WAV stores raw uncompressed samples (about 10 MB per minute for 44.1 kHz 16-bit stereo). Switching to Mono or a lower sample rate cuts the WAV size.",
    },
    {
      question: "What happens if my browser cannot open a file?",
      answer:
        "Format support depends on your browser engine (for example, some builds cannot decode certain WMA or ALAC files). Convert the clip to WAV, MP3, OGG or M4A first and try again.",
    },
  ],
  related: ["text-to-speech", "video-to-gif"],
  nextStep: { slug: "text-to-speech", text: "Need a spoken clip first? Listen to text with Text-to-Speech." },
});
