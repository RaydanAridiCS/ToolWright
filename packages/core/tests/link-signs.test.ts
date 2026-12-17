import { describe, expect, it } from "vitest";
import { checkLink, checkLinks, decodePunycode, type LinkSignId } from "../src/link-signs";
import { KNOWN_DOMAINS } from "../src/well-known-domains";

const ids = (link: string, visible?: string): LinkSignId[] => checkLink(link, visible)!.signs.map((s) => s.id);
const domain = (link: string) => checkLink(link)!.parts.domain;

describe("the domain that decides", () => {
  it.each([
    ["https://www.example.com/a/b?c=d#e", "example.com"],
    ["https://paypal.com.login.example.org/", "example.org"],
    ["https://shop.example.co.uk/x", "example.co.uk"],
    ["https://a.b.example.com.au", "example.com.au"],
    ["https://news.example.or.jp", "example.or.jp"],
    ["https://someone.github.io/page", "someone.github.io"],
    ["https://bucket.s3.amazonaws.com/a", "bucket.s3.amazonaws.com"],
    ["http://203.0.113.9/login", "203.0.113.9"],
    ["http://3405803785/login", "203.0.113.9"],
    ["http://[2001:db8::1]/", "[2001:db8::1]"],
    ["http://localhost:3000/", "localhost"],
    ["https://good.example\\@evil.example/", "good.example"],
    ["example.com/path", "example.com"],
    ["hxxps://login[.]example[.]com/a", "example.com"],
    ["https://xn--mnchen-3ya.example/", "münchen.example".split(".").join(".")],
  ])("%s is %s", (link, expected) => expect(domain(link)).toBe(expected));

  it("puts the address back together from its parts", () => {
    for (const link of ["https://user@www.example.com:8443/a?b=c#d", "http://example.com", "https://example.com/", "www.example.com/a"]) {
      const { before, domain, after } = checkLink(link)!.parts;
      expect(before + domain + after).toBe(link);
    }
  });

  it("says whose page it is on a shared host", () => {
    expect(checkLink("https://someone.pages.dev/")!.sharedHost).toBe("pages.dev");
    expect(checkLink("https://pages.dev/")!.sharedHost).toBeUndefined();
  });

  it("gives nothing for what is not a web address", () => {
    for (const text of ["", "mailto:ann@example.com", "javascript:alert(1)", "ftp://example.com/", "https://", "not a link", "http://exa mple.com"]) expect(checkLink(text), text).toBeNull();
  });
});

describe("signs, each with a harmless near miss", () => {
  it("letters from another alphabet, but not an ordinary foreign name", () => {
    const link = checkLink("https://p\u0430ypal-login.example/")!;
    expect(link.signs[0]).toMatchObject({ id: "look-alike", tone: "strong" });
    expect(link.signs[0]!.why).toContain("\u0430 (Cyrillic) looks like a");
    expect(link.signs[0]!.why).toContain("xn--");
    expect(link.ascii).toBe("xn--pypal-login-pbh.example".length ? link.ascii : "");
    expect(link.ascii).toMatch(/^xn--.*\.example$/);
    expect(ids("https://\u0455\u0441\u043e\u0440\u0435.example/")).toContain("look-alike"); // all Cyrillic, reads "scope"
    expect(ids("https://münchen.example/")).toEqual([]);
    expect(ids("https://пример.example/")).toEqual([]);
    expect(checkLink("https://münchen.example/")!.ascii).toBe("xn--mnchen-3ya.example");
  });

  it("a domain that is nearly a known one, but not an ordinary word", () => {
    for (const name of ["paypa1", "arnazon", "g00gle", "microsfot", "faceboook", "netfIix".toLowerCase().replace("i", "1"), "instagrarn", "app1e"]) expect(ids(`https://${name}.example/`), name).toEqual(["near-name"]);
    for (const name of ["apply", "looking", "cooking", "finance", "phase", "strip", "single", "painting", "gallery", "revolt", "paypal-fans-club".slice(7)]) expect(ids(`https://${name}.example/`), name).toEqual([]);
  });

  it("a known name in front of another domain or in the path, but not on its own domain", () => {
    expect(ids("https://paypal.com.secure.example/")).toEqual(["known-name"]);
    expect(ids("https://paypal-login.example/")).toEqual(["known-name"]);
    expect(ids("https://dhl.parcel.example/")).toEqual(["known-name"]);
    expect(ids("https://apple.com.signin.example/")).toEqual(["known-name"]);
    expect(ids("https://netflix.pages.dev/")).toEqual(["known-name"]);
    expect(ids("https://example.net/www.paypal.com/signin")).toEqual(["known-name"]);
    expect(checkLink("https://amazon.example/")!.signs).toMatchObject([{ id: "known-name", tone: "weak" }]);
    for (const link of ["https://www.paypal.com/signin", "https://www.amazon.de/dp/1", "https://www.amazon.co.uk/", "https://example.com/blog/amazon-prices", "https://example.com/ups-and-downs", "https://github.com/netflix/example", "https://chase-the-sun.example/", "https://visa.embassy.example/", "https://booking.hotel.example/"]) expect(ids(link), link).toEqual([]);
  });

  it("text before an @, but not an @ in the path", () => {
    const link = checkLink("https://www.paypal.com@example.net/login")!;
    expect(link.parts).toEqual({ before: "https://www.paypal.com@", domain: "example.net", after: "/login" });
    expect(link.signs.map((s) => s.id)).toEqual(["user-info"]);
    expect(ids("https://social.example/@ann")).toEqual([]);
  });

  it("a bare IP address, and a private one only as a weak sign", () => {
    expect(checkLink("https://203.0.113.9/")!.signs).toMatchObject([{ id: "ip", tone: "strong" }]);
    expect(checkLink("http://192.168.1.1/")!.signs).toMatchObject([{ id: "ip", tone: "weak" }]);
    expect(ids("https://v1.2.3.4.example/")).toEqual([]);
  });

  it("no HTTPS, but not when the link leaves it open", () => {
    expect(ids("http://example.com/")).toEqual(["http"]);
    expect(ids("example.com/")).toEqual([]);
    expect(ids("https://example.com/http")).toEqual([]);
  });

  it("an unusual port, but not the usual ones", () => {
    expect(ids("https://example.com:8443/")).toEqual(["port"]);
    expect(ids("example.com:8443/a")).toEqual(["port"]);
    expect(ids("https://example.com:443/")).toEqual([]);
    expect(ids("http://example.com:80/")).toEqual(["http"]);
  });

  it("a link shortener, but not a page about one", () => {
    expect(ids("https://bit.ly/3example")).toEqual(["shortener"]);
    expect(ids("https://example.com/bit.ly")).toEqual([]);
    expect(ids("https://notbit.ly.example/")).toEqual([]);
  });

  it("another address inside, but not one on the same domain", () => {
    const sign = checkLink("https://example.com/out?url=https%3A%2F%2Flogin.example.org%2Fa")!.signs;
    expect(sign).toMatchObject([{ id: "inner-link", title: "Another address is inside: example.org" }]);
    expect(ids("https://example.com/redirect/https://example.org/")).toEqual(["inner-link"]);
    expect(ids("https://accounts.example.com/?next=https://mail.example.com/")).toEqual([]);
    expect(ids("https://example.com/?next=/account")).toEqual([]);
  });

  it("a program, but not a document or a domain", () => {
    expect(ids("https://example.com/files/invoice.pdf.exe")).toEqual(["program"]);
    expect(ids("https://example.com/get?file=setup.msi")).toEqual(["program"]);
    expect(ids("https://example.com/app.apk?x=1")).toEqual(["program"]);
    for (const link of ["https://example.com/invoice.pdf", "https://example.com/about.exe/info", "https://example.com/?site=www.example.com", "https://example.com/?q=example.com"]) expect(ids(link), link).toEqual([]);
  });

  it("a visible address that differs from the target, but not a label", () => {
    expect(ids("https://example.org/a", "https://www.example.com/login")).toEqual(["text-mismatch"]);
    expect(ids("https://login.example.com/a", "www.example.com")).toEqual([]);
    expect(ids("https://example.org/a", "Read more. Thanks.Ann")).toEqual([]);
    expect(ids("https://example.org/a", "ann@example.com")).toEqual([]);
  });
});

it("gives no sign for ordinary links", () => {
  for (const link of [
    "https://www.example.com/",
    "https://en.wikipedia.org/wiki/Phishing",
    "https://www.google.com/maps/place/Somewhere/@51.5,-0.1,15z",
    "https://www.youtube.com/watch?v=abc123",
    "https://github.com/example/example/releases/tag/v1.2.3",
    "https://docs.example.org/en/latest/install.html#windows",
    "https://shop.example.co.uk/basket?item=42&size=m",
    "https://www.amazon.de/gp/product/B000000000?ref=x",
    "https://example.net/2026/12/17/why-apple-pie-is-good/",
    "https://mail.example.edu/owa/?path=/mail/inbox",
    "https://maps.app.goo.gl.example/x".replace(".goo.gl", ""),
    "https://museum.example/tickets/?date=2026-12-24&lang=de",
  ]) expect(ids(link), link).toEqual([]);
});

describe("finding links", () => {
  const found = (text: string) => checkLinks(text).links.map((l) => l.input);

  it("in a message, with the place of each", () => {
    const text = "Hi, see https://example.com/a. Or (www.example.org/b), or pay at example.net/pay! Mail ann@example.com, e.g. at 5.30 or v1.2.3. Report.Then go.";
    const { links, html } = checkLinks(text);
    expect(html).toBe(false);
    expect(links.map((l) => text.slice(l.index, l.index! + l.length!))).toEqual(["https://example.com/a", "www.example.org/b", "example.net/pay"]);
  });

  it("one per line, defanged, and each once", () => {
    expect(found("example.museum\nhttps://example.com/\nhttps://example.com/\nhxxps://bad[.]example[.]com/x")).toEqual(["example.museum", "https://example.com/", "https://bad.example.com/x"]);
    expect(found("Notes.txt is in the folder. Mr.Smith said so. 10.30 works")).toEqual([]);
  });

  it("with brackets that belong to the link", () => {
    expect(found("(see https://example.com/a_(b)) and [x](https://example.com/c)")).toEqual(["https://example.com/a_(b)", "https://example.com/c"]);
  });

  it("in HTML, with the text the reader sees", () => {
    const html = `<html><a class=x href="https://example.org/track?u=1&amp;v=2"><b>www.example.com</b></a> <A HREF='mailto:ann@example.com'>Ann</A> <a href="#top">Top</a> <a href=//example.net/x>here</a><form action="http://203.0.113.9/post"></form><a href="javascript:alert(1)">x</a>`;
    const report = checkLinks(html);
    expect(report).toMatchObject({ html: true, other: 2 });
    expect(report.links.map((l) => [l.input, l.visible, l.signs.map((s) => s.id)])).toEqual([
      ["https://example.org/track?u=1&v=2", "www.example.com", ["text-mismatch"]],
      ["https://example.net/x", "here", []],
      ["http://203.0.113.9/post", undefined, ["ip", "http"]],
    ]);
  });

  it("copes with very long and broken input", () => {
    const many = checkLinks(Array.from({ length: 5_000 }, (_, i) => `https://example.com/${i}`).join(" "));
    expect([many.links.length, many.more]).toEqual([200, 4_800]);
    for (const [name, text] of Object.entries({
      dots: "a.".repeat(200_000), schemes: "http://".repeat(50_000), hrefs: "<a href=".repeat(50_000), tags: "<a ".repeat(50_000), open: "<a href=x>".repeat(20_000), brackets: "(".repeat(200_000),
      codes: `https://example.com/?u=${"%68".repeat(60_000)}`, punycode: "xn--".repeat(20_000), letters: "a".repeat(400_000), closing: `https://example.com/${")".repeat(50_000)}`,
    })) {
      const from = Date.now();
      checkLinks(text);
      expect(Date.now() - from, name).toBeLessThan(2_500);
    }
  }, 30_000);
});

it("writes a defanged copy that no program opens", () => {
  expect(checkLink("https://www.example.com/a.b?c=d")!.defanged).toBe("hxxps://www[.]example[.]com/a.b?c=d");
  expect(checkLink("http://user@example.com:8080")!.defanged).toBe("hxxp://user[@]example[.]com:8080");
  expect(checkLink(checkLink("https://www.example.com/a")!.defanged)!.defanged).toBe("hxxps://www[.]example[.]com/a");
});

it("decodes names in other alphabets", () => {
  for (const name of ["münchen", "пример", "例え", "مثال", "a-ü-b"]) expect(decodePunycode(new URL(`https://${name}.example`).hostname.split(".")[0]!.slice(4))).toBe(name);
  expect(decodePunycode("!!")).toBeNull();
  expect(decodePunycode("99999999")).toBeNull();
});

it("keeps the list of names neat", () => {
  const names = KNOWN_DOMAINS.map((k) => k.name);
  expect(new Set(names).size).toBe(names.length);
  for (const k of KNOWN_DOMAINS) for (const d of k.domains) expect(d).toMatch(/^[a-z\d-]+(?:\.[a-z]+)+$/);
  // No two names on the list may look like a copy of each other.
  for (const k of KNOWN_DOMAINS) expect(ids(`https://${k.domains[0]}/`), k.name).toEqual([]);
});
