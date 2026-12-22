import { beforeAll, describe, expect, it } from "vitest";
import { BAND_STARTS, PASSWORD_BANDS, explainPassword, guessesInWords, loadPasswordChecker, type PasswordReport } from "../src/password-check";
import { generatePassphrase, generatePassword } from "../src/password";

let check: (password: string) => PasswordReport | null;
beforeAll(async () => {
  check = await loadPasswordChecker();
});
const report = (password: string) => check(password)!;
const band = (password: string) => PASSWORD_BANDS[report(password).band];
const kinds = (password: string) => report(password).parts.map((p) => p.kind);
const time = (password: string, id: string) => report(password).scenarios.find((s) => s.id === id)!.time;

describe("strength", () => {
  it.each(["password", "P@ssw0rd!", "drowssap", "michael1987", "qwertyuiop", "1qaz2wsx3edc", "aaaaaaaaaaaaaaaa", "abcabcabcabc", "13/05/1992", "monday", "correct horse battery staple", "Tr0ub4dor&3", "government", "encyclopedia", "neighbourhood", "Switzerland1", "UnitedStates"])(
    "calls %s very weak", (p) => expect(band(p)).toBe("Very weak"));
  it.each(["Summer2024!", "j4K9pQ2x", "liverpoolfc1892!", "P@ssw0rd-michael1987", "JohnSmith1985!", "London2012Olympics"])("calls %s weak", (p) => expect(band(p)).toBe("Weak"));
  it.each(["otter-fig-lunar-mint", "aX9$kQ2!mZ7&", "ILoveMyDogMax2019"])("calls %s fair", (p) => expect(band(p)).toBe("Fair"));
  it.each(["k7#Qz!m2Vx9$Lp4w"])("calls %s strong", (p) => expect(band(p)).toBe("Strong"));
  it.each(["V9!tRq2@Lm8#Xz5$Wp1&", "gravel-otter-lunar-fig-saddle-mint"])("calls %s very strong", (p) => expect(band(p)).toBe("Very strong"));

  it("agrees with Password Generator about what it makes", () => {
    let seed = 7;
    const random = (n: number) => Uint8Array.from({ length: n }, () => (seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0) >>> 24);
    const bands = (make: () => string) => Array.from({ length: 200 }, () => report(make()).band);
    expect(Math.min(...bands(() => generatePassword({ symbols: true }, random).password))).toBeGreaterThanOrEqual(3);
    expect(Math.min(...bands(() => generatePassphrase({}, random).password))).toBeGreaterThanOrEqual(3);
    expect(Math.max(...bands(() => generatePassphrase({ words: 4 }, random).password))).toBeLessThanOrEqual(2);
    // Random characters can hold a repeat or a short word by chance, so a few of the shorter ones are only "Fair".
    const sixteen = bands(() => generatePassword({ length: 16, symbols: true }, random).password);
    expect(Math.min(...sixteen)).toBeGreaterThanOrEqual(2);
    expect(sixteen.filter((n) => n >= 3).length).toBeGreaterThan(170);
  });

  it("counts a passphrase word by word, whatever stands between the words", () => {
    const guesses = ["otter fig lunar mint", "otter-fig-lunar-mint", "OtterFigLunarMint"].map((p) => report(p).guesses);
    for (const g of guesses) expect(g).toBeLessThan(BAND_STARTS[3]);
    expect(report("otter-fig-lunar-mint-gravel").guesses).toBeGreaterThan(guesses[1]!);
  });
});

describe("the reasons", () => {
  it("names each kind of pattern", () => {
    expect(kinds("password1987")).toEqual(["common", "date"]);
    expect(kinds("zxcvfr")).toEqual(["keyboard"]);
    expect(kinds("xyxyxyxyxy")).toEqual(["repeat"]);
    expect(kinds("abcdefgh")).toEqual(["sequence"]);
    expect(kinds("13.05.1992")).toEqual(["date"]);
    expect(kinds("xkqzvbnwpm")).toEqual(["unknown"]);
    expect(report("Hutchinson").parts[0]!.why).toBe("A name.");
  });
  it("finds a common password behind swapped letters and backwards, without writing it in the reason", () => {
    const [part] = report("P@ssw0rd").parts;
    expect(part).toMatchObject({ kind: "common", hides: "password", from: 1, to: 8 });
    expect(part!.why).toBe("One of the 100 most used passwords, with letters swapped for numbers or signs. Guessing programs try that too.");
    expect(report("drowssap").parts[0]).toMatchObject({ hides: "password" });
    for (const p of ["P@ssw0rd1987", "michael-otter", "Hutchinson13/05/1992"]) {
      const { parts, advice, scenarios } = report(p);
      const words = [...parts.map((x) => x.why), ...advice, ...scenarios.map((s) => s.time)].join(" ").toLowerCase();
      for (const x of parts) if (x.text.length > 3) expect(words).not.toContain(x.text.toLowerCase());
    }
  });
  it("does not read a word into three random characters", () => {
    expect(kinds("V9!tRq2@Lm8#Xz5$Wp1&")).toEqual(["unknown"]);
  });
  it("covers the whole password, in order", () => {
    for (const p of ["P@ssw0rd1987", "correct horse battery staple!", "k7#Qz!m2Vx9$Lp4w"]) expect(report(p).parts.map((x) => x.text).join("")).toBe(p);
  });
  it("gives advice that fits", () => {
    expect(report("password1").advice.join(" ")).toMatch(/longer.*common password/);
    expect(report("michael1987").advice.join(" ")).toMatch(/names, dates and years/);
    expect(report("To be or not to be, that is the question").advice.join(" ")).toMatch(/song, a book or a saying/);
    expect(report("пароль12345").advice.join(" ")).toMatch(/word lists are English/);
    expect(report("V9!tRq2@Lm8#Xz5$Wp1&").advice).toEqual(["Use it for one account only."]);
  });
});

describe("the numbers", () => {
  it("gives times as a range in words", () => {
    expect(time("password", "fast-hash")).toBe("less than a second");
    expect(time("aX9$kQ2!mZ7&", "fast-hash")).toBe("seconds to minutes");
    expect(time("k7#Qz!m2Vx9$Lp4w", "fast-hash")).toBe("days to months");
    expect(time("Zorvath1999x", "website")).toMatch(/or longer$/);
    for (const p of ["password", "Summer2024!", "k7#Qz!m2Vx9$Lp4w"]) for (const s of report(p).scenarios) expect(s.time).not.toMatch(/\d/);
  });
  it("writes a number of guesses in words", () => {
    expect([0, 1, 3, 4.2, 6, 8, 10, 15.9, 20.5, 21, 60].map(guessesInWords)).toEqual([
      "fewer than 10", "about 10", "about 1,000", "about 10,000", "about 1 million", "about 100 million", "about 10 billion", "about 1 quadrillion", "about 100 quintillion",
      "more than a sextillion", "more than a sextillion",
    ]);
  });
  it("never calls random characters easier than patterns", () => {
    for (const p of ["password", "aX9$kQ2!mZ7&", "otter-fig-lunar-mint", "é", "🎉🎉🎉"]) expect(report(p).guessesIfRandom).toBeGreaterThanOrEqual(report(p).guesses);
  });
  it("takes an empty, a very long and a strange text", () => {
    expect(check("")).toBeNull();
    const started = performance.now();
    expect(report("x7Q-".repeat(5000)).length).toBe(20_000);
    expect(report("a-".repeat(5000)).band).toBeLessThanOrEqual(4);
    expect(performance.now() - started).toBeLessThan(3000);
    expect(report(" \t\u0000\uD83D").length).toBe(4);
    expect(explainPassword("ab", { find: () => ({ guessesLog10: 0, sequence: [] }), isSmallWord: () => false })).toMatchObject({ band: 0, guesses: 0 });
  });
});
