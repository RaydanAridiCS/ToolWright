import { Fingerprint } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "unique-id-generator",
  name: "UUID, ULID & NanoID Generator",
  tagline: "Generate UUID v4, UUID v7, ULID and NanoID values in bulk.",
  description:
    "Generate random unique identifiers: UUID v4, time-ordered UUID v7, sortable ULIDs and compact NanoIDs. Create up to 1,000 at once with your browser's cryptographic random number generator.",
  primaryKeyword: "uuid generator",
  seoTitle: "UUID Generator: v4, v7, ULID and NanoID",
  seoDescription:
    "Generate UUID v4, time-ordered UUID v7, sortable ULIDs and NanoIDs in bulk, up to 1,000 at once. Free, in your browser.",
  answer:
    "UUID, ULID & NanoID Generator creates random unique identifiers in your browser: UUID v4, time-ordered UUID v7, sortable ULIDs and compact NanoIDs, up to 1,000 at once, using your browser's cryptographic random number generator.",
  category: "generators",
  keywords: ["uuid generator", "guid generator", "uuid v4", "uuid v7", "ulid generator", "nanoid", "random id"],
  icon: Fingerprint,
  popular: true,
  goodToKnow: [
    { label: "Types", text: "UUID v4, UUID v7, ULID and NanoID. UUID v1, v3 and v5 are not offered." },
    { label: "Amount", text: "1 to 1,000 IDs at a time (default 5). NanoID length runs from 4 to 64 (default 21). Results download as ids.txt." },
    { label: "Randomness", text: "Random bits come from crypto.getRandomValues, and NanoID uses rejection sampling to avoid bias." },
    { label: "Ordering", text: "UUID v7 and ULID start with a millisecond timestamp, but IDs made in the same millisecond are not ordered." },
    { label: "Upper case", text: "Upper case applies to every type. For a NanoID it merges letters that differ only by case, which shrinks its alphabet." },
  ],
  uses: [
    "Create UUIDs to seed a database or write tests.",
    "Generate sortable IDs with UUID v7 or ULID.",
    "Make short URL-friendly IDs with NanoID.",
    "Produce a list of up to 1,000 IDs and download it as a text file.",
  ],
  howTo: ["Choose UUID v4, UUID v7, ULID or NanoID.", "Set how many you need.", "Copy the list."],
  faq: [
    { question: "Which should I use, UUID v4 or v7?", answer: "v4 is fully random. v7 starts with a timestamp so values sort by creation time, which is friendlier to database indexes. Both are fine for uniqueness." },
    { question: "How random are these IDs?", answer: "The random bits come from crypto.getRandomValues, the browser's cryptographically secure random generator, never Math.random. UUID v4 has 122 random bits, v7 has 74, ULID has 80 and NanoID depends on its length. Do not use an ID as a password or a secret: use the Password Generator for that." },
    { question: "How are ULID and NanoID different from UUID?", answer: "ULID is 26 characters long, URL-safe and time-sortable like UUID v7. NanoID is a compact random string (default 21 characters, configurable from 4 to 64) suited to URLs and short IDs." },
    { question: "How many IDs can I generate at once?", answer: "Up to 1,000 IDs in one batch, with options for uppercase and removing hyphens from UUIDs. Nothing is sent to a server or stored in the URL." },
  ],
  nextStep: { slug: "hash-generator", text: "Need a hash rather than an ID? Generate SHA-256, MD5 and more." },
  related: ["password-generator", "hash-generator", "lorem-ipsum", "barcode-generator", "data-matrix-generator", "test-data-generator"],
});
