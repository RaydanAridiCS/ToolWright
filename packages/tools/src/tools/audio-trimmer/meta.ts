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
    "Audio Trimmer & WAV Converter cuts any audio file your browser can decode and saves a 16-bit or 24-bit PCM WAV file in your tab. Nothing is uploaded. It saves WAV only and does not make MP3 files.",
  category: "audio-video",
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
    { label: "Output format", text: "Saves uncompressed 16-bit or 24-bit PCM WAV only. It does not make MP3, M4A or OGG files." },
    { label: "Input formats", text: "Opens whatever your browser's Web Audio decoder supports, typically MP3, WAV, OGG, WebM, AAC/M4A and FLAC." },
    { label: "Sample rate", text: "Keeps the file's own sample rate for WAV, MP3, FLAC and OGG files. Other formats, such as M4A, are decoded at your device's rate, and the page says so." },
    { label: "Limits", text: "Files up to 200 MB, and the decoded sound has to fit in 256 MB of memory: about 12 minutes of stereo or 25 minutes of mono at 44,100 Hz. Longer audio is refused with a message." },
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
      question: "Can it save MP3 or M4A files?",
      answer:
        "No. It saves uncompressed PCM WAV only. Converting an MP3 or M4A to WAV does not bring back detail that the compressed file already dropped; it only avoids compressing the sound a second time.",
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
  related: ["subtitle-converter", "text-to-speech", "video-to-gif"],
  nextStep: { slug: "text-to-speech", text: "Need a spoken clip first? Listen to text with Text-to-Speech." },
});
