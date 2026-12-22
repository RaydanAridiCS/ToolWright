import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  OTP_ALGORITHMS,
  OTP_DEFAULTS,
  checkCode,
  codeMaker,
  counterAt,
  groupKey,
  newKey,
  otpauthLink,
  readKey,
  readSetup,
  secondsLeft,
  toBase32,
  type OtpAlgorithm,
  type OtpSetup,
} from "../src/one-time-code";

const ascii = (text: string) => new TextEncoder().encode(text);
const DIGITS = "1234567890";
/** The keys of RFC 6238, as long as the result of each hash. */
const RFC_KEYS: Record<OtpAlgorithm, Uint8Array> = { "SHA-1": ascii(DIGITS.repeat(2)), "SHA-256": ascii(`${DIGITS.repeat(3)}12`), "SHA-512": ascii(`${DIGITS.repeat(6)}1234`) };
const bytesOf = (key: string) => {
  const read = readKey(key);
  if (!read.ok) throw new Error(read.error);
  return read.bytes;
};

describe("published test values", () => {
  it("makes the codes of RFC 4226, appendix D", async () => {
    const make = await codeMaker(RFC_KEYS["SHA-1"], { algorithm: "SHA-1", digits: 6 });
    expect(await Promise.all(Array.from({ length: 10 }, (_, i) => make(i)))).toEqual(["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"]);
  });

  it.each([
    [59, "94287082", "46119246", "90693936"],
    [1111111109, "07081804", "68084774", "25091201"],
    [1111111111, "14050471", "67062674", "99943326"],
    [1234567890, "89005924", "91819424", "93441116"],
    [2000000000, "69279037", "90698825", "38618901"],
    [20000000000, "65353130", "77737706", "47863826"],
  ])("makes the codes of RFC 6238, appendix B, at %i seconds", async (seconds, ...codes) => {
    for (const [i, algorithm] of OTP_ALGORITHMS.entries()) {
      const make = await codeMaker(RFC_KEYS[algorithm], { algorithm, digits: 8 });
      expect(await make(counterAt(seconds * 1000, 30))).toBe(codes[i]);
    }
  });

  it("agrees with the HMAC of Node.js on random keys, times and lengths", async () => {
    for (let i = 0; i < 150; i++) {
      const key = randomBytes(1 + (i % 80));
      const algorithm = OTP_ALGORITHMS[i % 3] as OtpAlgorithm;
      const digits = 6 + (i % 3);
      const counter = randomBytes(4).readUInt32BE();
      const message = Buffer.alloc(8);
      message.writeBigUInt64BE(BigInt(counter));
      const mac = createHmac(algorithm.replace("-", ""), key).update(message).digest();
      const expected = String((mac.readUInt32BE((mac[mac.length - 1] as number) & 15) & 0x7fffffff) % 10 ** digits).padStart(digits, "0");
      expect(await (await codeMaker(key, { algorithm, digits }))(counter)).toBe(expected);
    }
  });
});

describe("setup keys", () => {
  it("reads and writes the Base32 of RFC 4648", () => {
    for (const [plain, key] of [["f", "MY"], ["fo", "MZXQ"], ["foo", "MZXW6"], ["foob", "MZXW6YQ"], ["fooba", "MZXW6YTB"], ["foobar", "MZXW6YTBOI"]] as const) {
      expect(toBase32(ascii(plain))).toBe(key);
      expect(readKey(key)).toEqual({ ok: true, bytes: ascii(plain), oddLength: false });
    }
    for (let i = 1; i < 70; i++) {
      const bytes = Uint8Array.from(randomBytes(i));
      expect(bytesOf(toBase32(bytes))).toEqual(bytes);
    }
  });

  it("reads a key as services print it", () => {
    expect(bytesOf(" mzxw 6ytb-oi====\n")).toEqual(ascii("foobar"));
    expect(groupKey("mzxw6ytboi==")).toBe("MZXW 6YTB OI");
    for (const odd of ["MZXW6YTBO", "MZXW6YTBOIA", "MZXW6Y"]) expect(readKey(odd)).toMatchObject({ ok: true, oddLength: true });
  });

  it("says what is wrong without repeating the key", () => {
    const why = (text: string) => {
      const read = readSetup(text);
      return read.ok ? "" : read.error;
    };
    expect(why("MZXW 0YTB")).toContain("Character 5 does not occur");
    expect(why("MZXW 0YTB")).toContain("the letter O");
    expect(why("MZXW!YTB")).not.toContain("It may be");
    expect(why("  ")).toContain("no setup key");
    expect(why("M")).toContain("too short");
    expect(why("M".repeat(2000))).toContain("too long");
    expect(why("https://example.com/?secret=MZXW6YTB")).toContain("does not start with otpauth://");
    expect(why("otpauth-migration://offline?data=CjEKCkhl")).toContain("export");
    expect(why("otpauth://hotp/x?secret=MZXW6YTB&counter=1")).toContain("count up");
    expect(why("otpauth://steam/x?secret=MZXW6YTB")).toContain("does not know");
    expect(why("otpauth://totp/x?issuer=y")).toContain("no key in this link");
    expect(why("otpauth://totp/x?secret=MZXW6YT8")).toContain("Character 8");
    expect(why("otpauth://totp/x?secret=MZXW6YTB&algorithm=MD5")).toContain("kind of code");
    expect(why("otpauth://totp/x?secret=MZXW6YTB&digits=5")).toContain("6, 7 or 8");
    for (const period of ["0", "-30", "4", "99999", "1e2"]) expect(why(`otpauth://totp/x?secret=MZXW6YTB&period=${period}`)).toContain("period");
    for (const text of ["SECRETKEY0", "otpauth://totp/x?secret=SECRETKEY0", "https://x.example/SECRETKEY"]) expect(why(text)).not.toMatch(/SECRET/);
  });

  it("reads a link, and writes one that reads the same", () => {
    expect(readSetup("otpauth://totp/Example%20Shop:ann%40example.com?secret=mzxw6ytboi&issuer=Example%20Shop")).toEqual({ ok: true, fromLink: true, setup: { ...OTP_DEFAULTS, key: "MZXW6YTBOI", issuer: "Example Shop", account: "ann@example.com" } });
    expect(readSetup("OTPAUTH://TOTP/ann?secret=MZXW6YTB&algorithm=HmacSHA256&digits=8&period=60")).toMatchObject({ ok: true, setup: { algorithm: "SHA-256", digits: 8, period: 60, issuer: "", account: "ann" } });
    expect(readSetup("otpauth://totp/50%:x?secret=MZXW6YTB")).toMatchObject({ ok: true, setup: { issuer: "50%", account: "x" } });
    const setup: OtpSetup = { key: newKey("SHA-512"), issuer: "Müller & Söhne", account: "test+1@example.com", algorithm: "SHA-512", digits: 7, period: 45 };
    expect(readSetup(otpauthLink(setup))).toEqual({ ok: true, fromLink: true, setup });
    expect(otpauthLink({ ...OTP_DEFAULTS, key: "MZXW6YTB", issuer: "", account: "" })).toBe("otpauth://totp/test?secret=MZXW6YTB&algorithm=SHA1&digits=6&period=30");
    expect(readSetup(otpauthLink({ ...setup, issuer: "a:b", account: "c:d" }))).toMatchObject({ setup: { issuer: "a b", account: "c d" } });
  });

  it("makes a new key as long as the hash", () => {
    expect(OTP_ALGORITHMS.map((algorithm) => bytesOf(newKey(algorithm)).length)).toEqual([20, 32, 64]);
    expect(newKey("SHA-1")).not.toBe(newKey("SHA-1"));
  });
});

describe("time", () => {
  it("counts the seconds that are left", () => {
    expect([0, 1_000, 29_999, 30_000, 45_500].map((now) => [counterAt(now, 30), secondsLeft(now, 30)])).toEqual([[0, 30], [0, 29], [0, 1], [1, 30], [1, 15]]);
  });

  it("says how far the other clock is off", async () => {
    const make = await codeMaker(RFC_KEYS["SHA-1"], OTP_DEFAULTS);
    const now = 1_800_000_010_000;
    const check = (code: string) => checkCode(make, code, now, OTP_DEFAULTS);
    const at = (seconds: number) => make(counterAt(now + seconds * 1000, 30));
    const code = await at(0);
    expect(await check(`${code.slice(0, 3)} ${code.slice(3)}`)).toEqual({ kind: "now" });
    expect(await check(await at(-30))).toEqual({ kind: "off", periods: -1, from: -40, to: -11 });
    expect(await check(await at(300))).toEqual({ kind: "off", periods: 10, from: 290, to: 319 });
    // The real difference always lies between the two numbers.
    for (const seconds of [-3590, -1234, -61, 25, 47, 900, 3590]) {
      const found = await check(await at(seconds));
      expect(found.kind).toBe("off");
      if (found.kind === "off") expect([found.from <= seconds, seconds <= found.to]).toEqual([true, true]);
    }
    expect(await check(await at(-7200))).toEqual({ kind: "none" });
    expect(await check("12345")).toEqual({ kind: "length", digits: 6 });
    expect(await check("12a456")).toEqual({ kind: "length", digits: 6 });
    expect(await checkCode(make, await make(3), 1_000, OTP_DEFAULTS)).toMatchObject({ kind: "off", periods: 3 });
  });
});
