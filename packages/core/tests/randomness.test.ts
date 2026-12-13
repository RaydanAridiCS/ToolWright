import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { encryptBytes, encryptText } from "../src/encrypt-file";
import { nanoid, randomString, ulid, uuidV4, uuidV7 } from "../src/ids";
import { generatePassphrase, generatePassword, randomInt } from "../src/password";
import { encryptPdf, OWNER_PASSWORD_ALPHABET, randomOwnerPassword } from "../src/pdf-crypto";

const ROOT = join(import.meta.dirname, "..", "..", "..");

/**
 * Math.random is not a secret source: it is not designed to be unpredictable. It may be used for a value nobody relies
 * on being unguessable: filler text, the order of lines, a list key, a seed that only makes a shape repeatable.
 *
 * It must never produce a password, a key, a salt, a nonce, a token or an identifier. Those come from
 * crypto.getRandomValues (see the second block below, which runs the generators with Math.random switched off).
 *
 * Every Math.random in the source is listed here with its file, how many times it appears and why that is fine. A new
 * use in a file that is not listed, or one more use in a listed file, fails this test until someone writes down why it
 * is not a secret value. Adding a file to the list is a decision to review, not a way round the test.
 */
const NOT_A_SECRET: Record<string, { uses: number; why: string }> = {
  "packages/core/src/lorem.ts": { uses: 1, why: "Picks filler words. Default of an injectable generator; the tests pass their own." },
  "packages/core/src/text.ts": { uses: 1, why: "Shuffles lines when the visitor chooses a random order. Default of an injectable generator." },
  "packages/tools/src/tools/lorem-ipsum/meta.ts": { uses: 1, why: "A sentence on the page that says the filler text uses Math.random." },
  "packages/tools/src/tools/password-generator/meta.ts": { uses: 1, why: "A sentence on the page that says passwords never use Math.random." },
  "packages/tools/src/tools/unique-id-generator/meta.ts": { uses: 1, why: "A sentence on the page that says IDs never use Math.random." },
  "packages/tools/src/tools/heic-to-jpg/Tool.tsx": { uses: 1, why: "A row id in the list of files on screen, never leaves the page." },
  "packages/tools/src/tools/merge-pdf/Tool.tsx": { uses: 1, why: "A React list key for a page thumbnail." },
  "packages/tools/src/tools/svg-shape-generator/Tool.tsx": { uses: 1, why: "A seed that only makes the same shape come back; shown to the visitor." },
};

/** Files whose job is to make a secret or an identifier. They must not mention Math.random at all, and must use the browser's secure source. */
const MAKES_SECRETS = [
  "packages/core/src/password.ts",
  "packages/core/src/ids.ts",
  "packages/core/src/pdf-crypto.ts",
  "packages/core/src/encrypt-file.ts",
  "packages/core/src/jwt-generator.ts",
  "packages/tools/src/tools/password-generator/Tool.tsx",
  "packages/tools/src/tools/unique-id-generator/Tool.tsx",
  "packages/tools/src/tools/jwt-generator/Tool.tsx",
  "packages/tools/src/tools/encrypt-file/Tool.tsx",
  "packages/tools/src/tools/protect-pdf/Tool.tsx",
];

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (["node_modules", ".next", "tests", "test-results", "coverage", "dist"].includes(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name) && !/\.generated\./.test(name) && !/\.d\.ts$/.test(name)) out.push(path);
  }
  return out;
}

const rel = (path: string) => relative(ROOT, path).replaceAll("\\", "/");
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe("where Math.random is used", () => {
  // Only first-party code: the libraries copied into apps/web/public at build time (PDF.js, OCR, HEIC) are not ours to list.
  const files = [...sourceFiles(join(ROOT, "packages")), ...sourceFiles(join(ROOT, "apps", "web", "src")), join(ROOT, "apps", "web", "public", "sw.js")];

  it("is only in the files listed as holding no secret, as often as listed", () => {
    const found: Record<string, number> = {};
    for (const file of files) {
      const uses = count(readFileSync(file, "utf8"), "Math.random");
      if (uses > 0) found[rel(file)] = uses;
    }
    const listed = Object.fromEntries(Object.entries(NOT_A_SECRET).map(([file, { uses }]) => [file, uses]));
    expect(found).toEqual(listed);
  });

  it("gives every listed use a reason", () => {
    for (const [file, { why }] of Object.entries(NOT_A_SECRET)) expect(why.length, file).toBeGreaterThan(20);
  });

  it("is not in any file that makes a password, key, salt, nonce, token or id, and those files use crypto.getRandomValues", () => {
    for (const file of MAKES_SECRETS) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(text, file).not.toContain("Math.random");
    }
    for (const file of ["packages/core/src/password.ts", "packages/core/src/ids.ts", "packages/core/src/pdf-crypto.ts", "packages/core/src/encrypt-file.ts", "packages/tools/src/tools/jwt-generator/Tool.tsx"]) {
      expect(readFileSync(join(ROOT, file), "utf8"), file).toContain("getRandomValues");
    }
  });

  it("lists the files that make secrets, so a renamed or deleted file cannot slip out of the check", () => {
    for (const file of MAKES_SECRETS) expect(statSync(join(ROOT, file)).isFile(), file).toBe(true);
  });
});

describe("the generators run on crypto.getRandomValues and never on Math.random", () => {
  afterEach(() => vi.restoreAllMocks());

  async function withMathRandomOff(run: () => unknown | Promise<unknown>) {
    vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random was called by a generator that makes a secret or an id");
    });
    const secure = vi.spyOn(globalThis.crypto, "getRandomValues");
    await run();
    return secure.mock.calls.length;
  }

  const plainPdf = async () => {
    const doc = await PDFDocument.create();
    doc.addPage([200, 200]);
    return doc.save();
  };

  it.each([
    ["password", () => generatePassword({ length: 24, symbols: true })],
    ["passphrase", () => generatePassphrase({ words: 6, includeNumber: true })],
    ["random integer", () => randomInt(10)],
    ["uuid v4", () => uuidV4()],
    ["uuid v7", () => uuidV7()],
    ["ulid", () => ulid()],
    ["nanoid", () => nanoid()],
    ["random string", () => randomString(32, "abc")],
    ["PDF owner password", () => randomOwnerPassword()],
    ["text encryption (salt and nonce)", () => encryptText("hello", "correct horse", { iterations: 100_000 })],
    ["file encryption (salt and nonce)", () => encryptBytes(new Uint8Array([1, 2, 3]), "correct horse", { iterations: 100_000 })],
  ])("%s", async (_name, make) => {
    expect(await withMathRandomOff(make)).toBeGreaterThan(0);
  });

  it("PDF protection (file key, salts, IVs, owner password)", async () => {
    const pdf = await plainPdf();
    expect(await withMathRandomOff(() => encryptPdf(pdf, { userPassword: "open sesame" }))).toBeGreaterThan(0);
  });

  it("two runs never give the same value", async () => {
    const results = await Promise.all([1, 2].map(() => encryptText("same", "same password", { iterations: 100_000 })));
    expect(results[0]).not.toBe(results[1]);
    expect(randomOwnerPassword()).not.toBe(randomOwnerPassword());
  });
});

describe("mapping random bytes onto a set of characters has no modulo bias", () => {
  /** Hands out 0, 1, 2 … 255, 0, 1 … so every byte value appears equally often. */
  const counting = () => {
    let next = 0;
    return (length: number) => Uint8Array.from({ length }, () => next++ % 256);
  };
  const tally = (text: string) => {
    const counts = new Map<string, number>();
    for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    return counts;
  };

  it.each([
    ["owner password alphabet (56)", OWNER_PASSWORD_ALPHABET],
    ["letters and digits (62)", "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"],
    ["lower case (26)", "abcdefghijklmnopqrstuvwxyz"],
    ["digits (10)", "0123456789"],
    ["symbols (27)", "!@#$%^&*()-_=+[]{};:,.<>?/~"],
  ])("%s: every character is equally likely", (_name, alphabet) => {
    const accepted = 256 - (256 % alphabet.length);
    const counts = tally(randomString(accepted * 3, alphabet, counting()));
    expect(counts.size).toBe(alphabet.length);
    expect(new Set(counts.values()).size).toBe(1);
  });

  it("the check can fail: taking the byte modulo the set size is biased for a set of 56", () => {
    const alphabet = OWNER_PASSWORD_ALPHABET;
    const naive = tally(Array.from({ length: 256 }, (_, byte) => alphabet[byte % alphabet.length]).join(""));
    expect(new Set(naive.values()).size).toBe(2);
  });

  it("the owner password never uses a byte that would favour a character", () => {
    // 224 to 255 are the bytes left over after four full rounds of 56; they must be skipped.
    const skipped = Uint8Array.from({ length: 4096 }, (_, i) => (i % 2 === 0 ? 255 : 0));
    expect(randomOwnerPassword(10, () => skipped)).toBe(OWNER_PASSWORD_ALPHABET[0]?.repeat(10));
    expect(randomOwnerPassword(20)).toMatch(/^[A-HJ-NP-Za-km-z2-9]{20}$/);
  });

  it("randomInt skips values from the incomplete last round", () => {
    // 4294967295 mod 10 would be 5; it is above the last full round of ten, so the next value is used.
    const values = [new Uint8Array([255, 255, 255, 255]), new Uint8Array([0, 0, 0, 7])];
    let call = 0;
    expect(randomInt(10, () => values[call++] as Uint8Array)).toBe(7);
    expect(call).toBe(2);
  });
});
