import { describe, expect, it } from "vitest";
import { assignPlaceholders, findPrivateData, hidePrivateData, linkHoldsSecret, passesIbanCheck, passesLuhn, restorePrivateData, type PrivateKind, type PrivateWord } from "../src/hide-private-data";

// Every value here is invented. Keys are put together at run time, so no scanner takes this file for a leak.
const mixed = (n: number) => "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0u1V2w3X4y5Z6".slice(0, n);
const iban = (country: string, account: string) => {
  for (let i = 2; i < 99; i++) {
    const value = `${country}${String(i).padStart(2, "0")}${account}`;
    if (passesIbanCheck(value)) return value;
  }
  throw new Error("no check digits");
};
const card = (start: string) => Array.from({ length: 10 }, (_, d) => start + d).find(passesLuhn)!;
const four = (s: string) => s.replace(/(.{4})(?=.)/g, "$1 ");

const IBAN = iban("DE", "999999990123456789".slice(0, 18));
const CARD = card("453212345678901");
const JWT = `eyJ${mixed(20)}.eyJ${mixed(30)}.${mixed(43)}`;
const AWS = `AKIA${"EXAMPLE1".repeat(2)}`;
const PEM = `-----BEGIN PRIVATE KEY-----\n${mixed(50)}\n${mixed(50)}\n-----END PRIVATE KEY-----`;

const found = (text: string, words: PrivateWord[] = []) => findPrivateData(text, words).map((m) => [m.kind, m.value]);
const kinds = (text: string) => findPrivateData(text).map((m) => m.kind);

/** Sends a text out and takes it back, with an optional change on the way. */
function trip(text: string, words: PrivateWord[] = [], change = (s: string) => s) {
  const matches = findPrivateData(text, words);
  const placeholders = assignPlaceholders(matches, text);
  const hidden = hidePrivateData(text, matches, placeholders);
  return { hidden: hidden.text, marks: hidden.marks, back: restorePrivateData(change(hidden.text), placeholders) };
}

const EVERYTHING = `Dear Ms Sample,

write to ann@example.com (or Bob.Smith+work@mail.example.org), or call +44 20 7946 0123 or (212) 555-0123.
Card ${four(CARD)}, account ${four(IBAN)}. Server 203.0.113.7 and 2001:db8::8a2e:370:7334.
Reset: https://example.com/reset?token=${mixed(24)}. Key ${AWS}, session ${JWT}.
password: Sommer2024!
${PEM}
Regards, Sample Ltd. Write to ann@example.com again.`;
const WORDS: PrivateWord[] = [{ text: "Sample Ltd", kind: "company" }, { text: "Ms Sample", kind: "name" }];

describe("a text with every type", () => {
  it("goes out without any of the values", () => {
    const { hidden } = trip(EVERYTHING, WORDS);
    expect(hidden).toBe(`Dear [NAME_1],

write to [EMAIL_1] (or [EMAIL_2]), or call [PHONE_1] or [PHONE_2].
Card [CARD_1], account [IBAN_1]. Server [IP_1] and [IP_2].
Reset: [LINK_1]. Key [KEY_1], session [KEY_2].
password: [PASSWORD_1]
[KEY_3]
Regards, [COMPANY_1]. Write to [EMAIL_1] again.`);
  });

  it("comes back identical, and the marks point at the placeholders", () => {
    const { hidden, marks, back } = trip(EVERYTHING, WORDS);
    expect(back.text).toBe(EVERYTHING);
    expect(back).toMatchObject({ restored: 16, unknown: [], missing: [] });
    expect(marks.map((m) => hidden.slice(m.index, m.index + m.length)).every((p) => /^\[[A-Z]+_\d+\]$/.test(p))).toBe(true);
  });
});

describe("patterns", () => {
  it("finds email addresses in many forms", () => {
    expect(found("a@example.com, <b.c-d_e%f+g@sub.example.co.uk>; mailto:h@example.org. jörg@beispiel.example")).toEqual(
      ["a@example.com", "b.c-d_e%f+g@sub.example.co.uk", "h@example.org", "jörg@beispiel.example"].map((v) => ["email", v]),
    );
    expect(found("user@localhost, @handle, a@b, 5@3.2")).toEqual([]);
  });

  it("finds phone numbers of several countries", () => {
    for (const phone of ["+44 20 7946 0123", "+44 (0)20 7946 0958", "+33 6 12 34 56 78", "+4930123456", "0049 30 123456", "(212) 555-0123", "212-555-0123", "1-212-555-0123", "212.555.0123", "06 12 34 56 78", "020 7946 0958", "(020) 7946 0958", "0612345678", "030/1234567"]) {
      expect(found(`Call ${phone}, please.`), phone).toEqual([["phone", phone]]);
    }
    expect(found("Tel.: 70 123 456 / Fax 123456")).toEqual([["phone", "70 123 456"], ["phone", "123456"]]);
  });

  it("does not take dates, prices, versions and other numbers for a phone, a card or an address", () => {
    for (const text of ["17.12.2026 10:30", "2026-12-17", "01/02/2026 12", "Version 1.2.3.4", "v10.0.0.1", "EUR 1,234,567.89", "order 123456789", "1700000000000", "10:30:00", "page 100-200", "ISBN 978-3-16-148410-0", "127.0.0.1", "std::cout", "0.0123456789", "3 000 000 people", "1234 5678 9012 3456"]) {
      expect(found(text), text).toEqual([]);
    }
  });

  it("finds a card number only with the right check digit", () => {
    expect(passesLuhn(CARD)).toBe(true);
    expect(found(`order 12 ${four(CARD)} 12 27`)).toEqual([["card", four(CARD)]]);
    expect(found(CARD)).toEqual([["card", CARD]]);
    expect(found(CARD.slice(0, 15) + ((Number(CARD[15]) + 1) % 10))).toEqual([]);
    expect(found("4444 4444 4444 4444")).toEqual([]);
  });

  it("finds an IBAN only with the right check digits, and stops at its end", () => {
    const lebanon = iban("LB", "00AB01234567890123456789".slice(0, 24));
    expect(found(`IBAN ${four(IBAN)} BIC EXAMPLEX`)).toEqual([["iban", four(IBAN)]]);
    expect(found(`${lebanon}.`)).toEqual([["iban", lebanon]]);
    expect(kinds(IBAN.replace(/.$/, (d) => String((Number(d) + 1) % 10)))).not.toContain("iban");
  });

  it("finds IP addresses", () => {
    expect(found("from 192.168.1.20:8080, 203.0.113.255. 2001:db8::1: refused; fe80::1ff:fe23:4567:890a")).toEqual(
      ["192.168.1.20", "203.0.113.255", "2001:db8::1", "fe80::1ff:fe23:4567:890a"].map((v) => ["ip", v]),
    );
    expect(found("256.1.1.1 and 1.2.3 and 1.2.3.4.5")).toEqual([]);
  });

  it("finds links that open something by themselves, and leaves ordinary ones", () => {
    for (const url of [`https://example.com/a?x=1&access_token=${mixed(12)}`, `https://example.com/#id_token=${mixed(12)}`, "postgres://app:s3cret@db.example.com:5432/main", "https://user:pw@example.com/", `https://hooks.example.com/services/T0/B0/${mixed(24)}`, "https://example.com/f?X-Amz-Signature=abcdef012345"]) {
      expect(found(`See (${url}).`), url).toEqual([["link", url]]);
    }
    for (const url of ["https://example.com/", "https://example.com/2026/12/17/how-to-write-a-good-long-title-in-2026", "https://example.com/?q=token&page=2", "https://example.com/?keyword=something", "https://example.com:8080/a"]) expect(linkHoldsSecret(url), url).toBe(false);
  });

  it("finds the key formats of the providers", () => {
    const keys = [
      ...["ghp_", "gho_", "ghu_", "ghs_", "ghr_"].map((p) => p + mixed(36)),
      `github_pat_${mixed(22)}_${mixed(40)}`, `ghs_12345_${JWT}`, `AIza${mixed(35)}`, `sk_${"live"}_${mixed(24)}`, `rk_${"test"}_${mixed(24)}`, `whsec_${mixed(32)}`,
      `xoxb-123456789012-${mixed(24)}`, `xapp-1-${mixed(20)}`, `glpat-${mixed(20)}`, `sk-ant-api03-${mixed(40)}`, AWS, `ASIA${"EXAMPLE1".repeat(2)}`, JWT, PEM, PEM.replace(/PRIVATE KEY/g, "RSA PRIVATE KEY"), PEM.replace(/\n/g, "\\n"),
    ];
    for (const key of keys) expect(found(`x: ${key} end`), key.slice(0, 12)).toEqual([["key", key]]);
    expect(found(`A long random word ${mixed(40)} too`)).toEqual([["key", mixed(40)]]);
    expect(found("-----BEGIN PUBLIC KEY----- AKIA short, internationalization-of-applications-in-practice, 0123456789abcdef0123456789abcdef01234567")).toEqual([]);
  });

  it("hides a key block that was cut off, but not the text after it", () => {
    expect(found(`-----BEGIN PRIVATE KEY-----\n${mixed(50)}\n\nHello there, this is text.`)).toEqual([["key", `-----BEGIN PRIVATE KEY-----\n${mixed(50)}`]]);
  });

  it("finds a password or a secret behind its label", () => {
    expect(found("Password: hunter2! and PASSWD=abc-12345; pwd: x9#kk2L.")).toEqual([["password", "hunter2!"], ["password", "abc-12345"], ["password", "x9#kk2L"]]);
    expect(found('{"db_password": "pa55word", "client_secret":"abc_def_1"}')).toEqual([["password", "pa55word"], ["key", "abc_def_1"]]);
    expect(found("Authorization: Bearer abc.def-123")).toEqual([["key", "abc.def-123"]]);
    expect(found(`AccountKey=${mixed(40)}==;EndpointSuffix=x`)[0]![0]).toBe("key");
    for (const text of ["Password: required", "The password is case-sensitive.", "token: [KEY_1]", "Forgot password? Click here", "a secret garden", "password reset 2026-12"]) expect(found(text), text).toEqual([]);
  });
});

describe("the visitor's own words", () => {
  it("match whole words in any case, and lose to a longer match", () => {
    expect(found("Smith met smith's brother at Smithfield. smith@example.com", [{ text: "Smith", kind: "name" }])).toEqual([["name", "Smith"], ["name", "smith"], ["email", "smith@example.com"]]);
    expect(found("Anna  Maria\nLee", [{ text: " anna maria lee ", kind: "name" }])).toEqual([["name", "Anna  Maria\nLee"]]);
    expect(found("C++ (R&D) team", [{ text: "C++ (R&D)", kind: "other" }])).toEqual([["other", "C++ (R&D)"]]);
    expect(found("田中さんは東京", [{ text: "田中", kind: "name" }])).toEqual([["name", "田中"]]);
    expect(found("أحمد يعمل هنا", [{ text: "أحمد", kind: "name" }])).toEqual([["name", "أحمد"]]);
    expect(found("a b c", [{ text: "a", kind: "name" }, { text: "  ", kind: "name" }])).toEqual([]);
  });
});

describe("placeholders", () => {
  it("skip numbers the text already uses, so it still comes back identical", () => {
    const text = "Write [EMAIL_1] and (email 2) as in ann@example.com";
    const { hidden, back } = trip(text);
    expect(hidden).toBe("Write [EMAIL_1] and (email 2) as in [EMAIL_3]");
    expect(back.text).toBe(text);
  });

  it("stay the same for a value that went out before", () => {
    const first = assignPlaceholders(findPrivateData("a@example.com b@example.com"), "", new Map());
    const second = assignPlaceholders(findPrivateData("c@example.com b@example.com"), "", first);
    expect(Object.fromEntries(second)).toEqual({ "c@example.com": "[EMAIL_3]", "b@example.com": "[EMAIL_2]" });
  });

  it("are not put in for a value that was switched off", () => {
    const text = "a@example.com b@example.com";
    const matches = findPrivateData(text);
    expect(hidePrivateData(text, matches, assignPlaceholders(matches, text), new Set(["a@example.com"])).text).toBe("a@example.com [EMAIL_2]");
  });
});

describe("restoring", () => {
  const pairs = new Map([["ann@example.com", "[EMAIL_1]"], ["Ann", "[NAME_1]"], ["+44 20 7946 0123", "[PHONE_12]"]]);
  it("handles placeholders the AI wrote differently", () => {
    for (const form of ["[EMAIL_1]", "[email_1]", "[EMAIL 1]", "[EMAIL-1]", "[EMAIL1]", "[ EMAIL_1 ]", "\\[EMAIL\\_1\\]", "[EMAIL\\_1]", "{EMAIL_1}", "{{EMAIL_1}}", "<EMAIL_1>", "<<EMAIL_1>>", "&lt;EMAIL_1&gt;", "(EMAIL_1)", "((email_1))", "【EMAIL_1】", "EMAIL_1", "email\\_1", "[EMAIL_01]"]) {
      expect(restorePrivateData(`To ${form}, hi`, pairs).text, form).toBe("To ann@example.com, hi");
    }
    expect(restorePrivateData("**[NAME_1]**'s number is `[PHONE_12]`", pairs).text).toBe("**Ann**'s number is `+44 20 7946 0123`");
    expect(restorePrivateData("[[EMAIL_1]] and [EMAIL_1](mailto:[EMAIL_1])", pairs).text).toBe("[ann@example.com] and ann@example.com(mailto:ann@example.com)");
  });

  it("lists what it could not match and what did not come back", () => {
    expect(restorePrivateData("[EMAIL_7] wrote to {name_1} and [PHONE_1]", pairs)).toEqual({ text: "[EMAIL_7] wrote to Ann and [PHONE_1]", restored: 1, unknown: ["[EMAIL_7]", "[PHONE_1]"], missing: ["[EMAIL_1]", "[PHONE_12]"] });
  });

  it("leaves ordinary words alone", () => {
    const text = "Phone 1 is here, name 1, link1, my_email_1x, card 1 of 2 (see page 3)";
    expect(restorePrivateData(text, pairs)).toMatchObject({ text, restored: 0, unknown: [] });
  });

  it("does not read a restored value as another placeholder", () => {
    expect(restorePrivateData("[NAME_1]", new Map([["[EMAIL_1]", "[NAME_1]"], ["x@example.com", "[EMAIL_1]"]])).text).toBe("[EMAIL_1]");
  });
});

it("stays quick with a huge text and with hostile ones", () => {
  const start = performance.now();
  findPrivateData("Ann wrote to ann@example.com from 203.0.113.7 on 2026-12-17. ".repeat(20_000), [{ text: "Ann", kind: "name" }]);
  for (const c of ["a", "1", "1 ", "+1", "a.", "A1", ":1", "0 ", "(0", "password ", "eyJa.", "-----BEGIN PRIVATE KEY-----", "http://", "1-", "Ä", "["]) findPrivateData(c.repeat(Math.ceil(200_000 / c.length)));
  restorePrivateData("[EMAIL_".repeat(30_000), new Map([["a", "[EMAIL_1]"]]));
  expect(performance.now() - start).toBeLessThan(15_000);
});

it("names every kind", () => {
  const all: PrivateKind[] = ["email", "phone", "card", "iban", "ip", "link", "key", "password", "name", "company", "other"];
  expect(new Set(all).size).toBe(11);
});
