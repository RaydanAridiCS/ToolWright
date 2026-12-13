import { CalendarClock } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "timestamp-converter",
  name: "Unix Timestamp Converter",
  tagline: "Convert Unix timestamps to dates and back, in any time zone.",
  description:
    "Convert epoch timestamps in seconds, milliseconds, microseconds or nanoseconds to human-readable dates, and dates back to timestamps. Shows ISO 8601, UTC, relative time and any IANA time zone, with a live clock. Runs in your browser.",
  primaryKeyword: "unix timestamp converter",
  seoTitle: "Unix Timestamp Converter: Epoch to Date",
  seoDescription:
    "Convert Unix epoch timestamps in seconds, milliseconds or nanoseconds to dates and back, in any time zone. Free, runs in your browser.",
  answer:
    "Unix Timestamp Converter turns epoch timestamps in seconds, milliseconds, microseconds or nanoseconds into readable dates, and dates back into timestamps. It shows ISO 8601, UTC, relative time and any IANA time zone, with a live clock, and runs in your browser.",
  category: "developer",
  keywords: ["unix timestamp", "epoch converter", "timestamp to date", "date to timestamp", "epoch time", "unix time now"],
  icon: CalendarClock,
  popular: true,
  goodToKnow: [
    { label: "Units", text: "A bare number is read by its size: seconds below 1e11, milliseconds below 1e14, microseconds below 1e17, otherwise nanoseconds. The detected unit is shown." },
    { label: "Dates", text: "Other text goes to your browser's date parser, which differs between browsers. A date and time with no zone is read as your local time, but a date alone, like 2026-10-19, is read as UTC." },
    { label: "Results", text: "ISO 8601 in UTC, local time, the chosen zone, relative time, Unix seconds and milliseconds, RFC 2822, day of year, ISO week and leap year." },
    { label: "Precision", text: "A date-and-time field works to the second. Nanosecond values lose precision because they are held as JavaScript numbers." },
  ],
  uses: [
    "Turn a Unix timestamp from a log into a readable date.",
    "Get the epoch seconds for a date to use in an API call.",
    "Tell whether a long number is in seconds or milliseconds.",
    "See how long ago or how far ahead a timestamp is.",
  ],
  howTo: ["Paste a timestamp, or pick a date.", "Read the date in ISO 8601, UTC and the time zone you choose.", "Copy the value you need."],
  faq: [
    { question: "How does it know if a number is seconds or milliseconds?", answer: "By magnitude: values below 100 billion are treated as seconds, then milliseconds, microseconds and nanoseconds as the numbers grow. The detected unit is shown." },
    { question: "What is a Unix timestamp?", answer: "It is the number of seconds (or milliseconds) elapsed since 1970-01-01 00:00:00 UTC, without leap seconds. Negative numbers represent dates before 1970." },
    { question: "Can I convert a date in a specific time zone to a timestamp?", answer: "Yes. Choose any IANA time zone in the selector, then pick a date and time under Date to timestamp to get Unix seconds, milliseconds and ISO 8601 UTC." },
    { question: "Are my timestamps or dates sent to a server?", answer: "No. Every conversion and the live clock run in your browser using your browser's built-in IANA time zone data." },
  ],
  nextStep: { slug: "time-zone-converter", text: "Need the same moment in several cities? Convert between time zones." },
  related: ["time-zone-converter", "date-calculator", "cron-explainer"],
});
