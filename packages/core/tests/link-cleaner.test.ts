import { describe, expect, it } from "vitest";
import { cleanLinks, stripTracking } from "../src/link-cleaner";

const clean = (text: string) => cleanLinks(text).text;

const ANSWER = `# Two days in Lisbon

Start at the [São Jorge Castle](https://example.com/castle?utm_source=chatgpt.com), then walk down
(see https://en.example.org/wiki/Alfama_(Lisbon)?utm_source=chatgpt.com&action=view).

| Place | Link |
| --- | --- |
| Tram 28 | https://example.net/tram?line=28&utm_source=chatgpt.com&utm_medium=referral|

- **Food:** <https://example.com/food?id=7&fbclid=IwAR0abc_#menu>
- Tickets: https://example.com/tickets?day=2&gclid=Cj0K. Book early!  

\`\`\`bash
echo "a & b"   # two  spaces stay
\`\`\`
`;

describe("cleanLinks", () => {
  it("cleans a Markdown answer with five links and leaves the rest identical", () => {
    const result = cleanLinks(ANSWER);
    expect(result.text).toBe(
      ANSWER.replace("castle?utm_source=chatgpt.com", "castle")
        .replace("?utm_source=chatgpt.com&action=view", "?action=view")
        .replace("&utm_source=chatgpt.com&utm_medium=referral", "")
        .replace("&fbclid=IwAR0abc_", "")
        .replace("&gclid=Cj0K", ""),
    );
    expect(result).toMatchObject({ links: 5, changed: 5 });
    expect(result.parameters.map((p) => [p.id, p.count, p.removed])).toEqual([
      ["utm_source", 3, true],
      ["utm_medium", 1, true],
      ["fbclid", 1, true],
      ["gclid", 1, true],
    ]);
  });

  it.each([
    ["See https://a.com/?utm_source=x.", "See https://a.com/."],
    ["Did you see https://a.com/p?utm_source=x?! Yes", "Did you see https://a.com/p?! Yes"],
    ["(https://a.com/p?utm_source=x)", "(https://a.com/p)"],
    ["(at https://a.com/p?utm_source=x), and", "(at https://a.com/p), and"],
    ["[a](https://a.com/p?utm_source=x)", "[a](https://a.com/p)"],
    ['[a](https://a.com/p?utm_source=x "Title")', '[a](https://a.com/p "Title")'],
    ["[https://a.com?utm_source=x](https://a.com?utm_source=x)", "[https://a.com](https://a.com)"],
    ["[a]: https://a.com/p?utm_source=x", "[a]: https://a.com/p"],
    ["**https://a.com/p?utm_source=x**", "**https://a.com/p**"],
    ["_https://a.com/p?utm_source=x_", "_https://a.com/p_"],
    ["_see https://a.com/p?utm_source=x_ now", "_see https://a.com/p_ now"],
    ["https://a.com/p?fbclid=ab_", "https://a.com/p"],
    ["~~https://a.com/p?utm_source=x~~", "~~https://a.com/p~~"],
    ["`https://a.com/p?utm_source=x`", "`https://a.com/p`"],
    ["https://a.com/p?utm_source=x[1][2]", "https://a.com/p[1][2]"],
    ["https://a.com/p?utm_source=x【4†source】", "https://a.com/p【4†source】"],
    ["“https://a.com/p?utm_source=x”", "“https://a.com/p”"],
    ["https://a.com/p?utm_source=x，然后", "https://a.com/p，然后"],
    ["https://a.com/p?utm_source=x这是", "https://a.com/p这是"],
    ["https://a.com/p?utm_campaign=夏季&id=1", "https://a.com/p?id=1"],
    ["https://a.com/p?utm_campaign=夏季", "https://a.com/p"],
    ["زوروا https://a.com/p?utm_source=x، شكرا", "زوروا https://a.com/p، شكرا"],
    ["www.a.com/p?utm_source=x&b=1", "www.a.com/p?b=1"],
    ["HTTPS://A.com/P?UTM_Source=x&B=1", "HTTPS://A.com/P?B=1"],
  ])("finds where a link ends: %s", (text, expected) => expect(clean(text)).toBe(expected));

  it("keeps brackets that belong to the link", () => {
    expect(clean("https://a.com/Foo_(bar)?utm_source=x")).toBe("https://a.com/Foo_(bar)");
    expect(clean("([b](https://a.com/Foo_(bar)?utm_source=x&f[]=1))")).toBe("([b](https://a.com/Foo_(bar)?f[]=1))");
  });

  it("cleans the attributes of HTML, and keeps &amp; as it is", () => {
    expect(clean('<a href="https://a.com/p?a=1&amp;utm_source=x&amp;b=2">go</a>')).toBe('<a href="https://a.com/p?a=1&amp;b=2">go</a>');
    expect(clean("<a href='https://a.com/p?utm_source=x&amp;b=2'>go</a>")).toBe("<a href='https://a.com/p?b=2'>go</a>");
    expect(clean("<a href=https://a.com/p?utm_source=x>go</a>")).toBe("<a href=https://a.com/p>go</a>");
    expect(clean('<p data-x="{&quot;u&quot;:&quot;https://a.com/p?utm_source=x&quot;}">')).toBe('<p data-x="{&quot;u&quot;:&quot;https://a.com/p&quot;}">');
    expect(clean("open('https://a.com/p?utm_source=x','_blank');")).toBe("open('https://a.com/p','_blank');");
    expect(clean('{"u":"https://a.com/p?utm_source=x\\n"}')).toBe('{"u":"https://a.com/p\\n"}');
  });

  it("does not rewrite what stays in a link", () => {
    for (const text of ["https://a.com", "https://a.com?b", "https://a.com/A%20b?q=a+b&c=%c3%a9&&d", "https://a.com/?", "https://a.com/#", "HTTP://A.COM:80/x"]) expect(clean(text)).toBe(text);
    expect(clean("https://a.com?q=a%20b+c&utm_source=x&flag&e=#top")).toBe("https://a.com?q=a%20b+c&flag&e=#top");
    expect(clean("https://a.com?utm_source=x#top")).toBe("https://a.com#top");
  });

  it("cleans campaign tags after the #", () => {
    expect(clean("https://a.com/p#pk_campaign=x&pk_kwd=y")).toBe("https://a.com/p");
    expect(clean("https://a.com/#/shop?utm_source=x&id=1")).toBe("https://a.com/#/shop?id=1");
    expect(clean("https://a.com/p?utm_source=x#:~:text=utm_source,here")).toBe("https://a.com/p#:~:text=utm_source,here");
  });

  it("leaves a text without links, and words that only look like a parameter", () => {
    const text = "utm_source=x is a tag.\r\n\tfbclid too:  https:// www. ://a.com/?utm_source=x \u00A0";
    expect(cleanLinks(text)).toEqual({ text, links: 0, changed: 0, parameters: [] });
    expect(clean("https://a.com/?my_utm_source=1&utm=2&fbclid2=3&next=utm_source")).toBe("https://a.com/?my_utm_source=1&utm=2&fbclid2=3&next=utm_source");
  });

  it("does not touch an address inside another one", () => {
    const redirect = "https://a.com/go?url=https%3A%2F%2Fb.com%2F%3Futm_source%3Dx&id=1";
    expect(clean(redirect)).toBe(redirect);
  });

  it("keeps a parameter that is switched off, in every link", () => {
    const text = "https://a.com/?utm_source=x&gclid=1 https://b.com/?UTM_SOURCE=y";
    const result = cleanLinks(text, { keep: ["utm_source"] });
    expect(result.text).toBe("https://a.com/?utm_source=x https://b.com/?UTM_SOURCE=y");
    expect(result).toMatchObject({ links: 2, changed: 1 });
    expect(result.parameters.map((p) => [p.name, p.count, p.removed])).toEqual([
      ["utm_source", 2, false],
      ["gclid", 1, true],
    ]);
  });

  it("shows ref but keeps it, because it can be the version that the page opens", () => {
    const text = "https://api.github.com/repos/a/b/contents/c?ref=v2&utm_source=x";
    const result = cleanLinks(text);
    expect(result.text).toBe("https://api.github.com/repos/a/b/contents/c?ref=v2");
    expect(result.parameters.map((p) => [p.id, p.removed, p.unsure])).toEqual([
      ["ref", false, true],
      ["utm_source", true, false],
    ]);
    expect(cleanLinks(text, { remove: ["ref"] }).text).toBe("https://api.github.com/repos/a/b/contents/c");
  });

  it("takes the share tags of a site only on that site", () => {
    expect(clean("https://www.youtube.com/watch?v=abc&si=1&t=30")).toBe("https://www.youtube.com/watch?v=abc&t=30");
    expect(clean("https://youtu.be/abc?si=1&t=30")).toBe("https://youtu.be/abc?t=30");
    expect(clean("https://x.com/a/status/1?s=20&t=abc")).toBe("https://x.com/a/status/1");
    expect(clean("https://x.com/search?q=a&s=1&t=2")).toBe("https://x.com/search?q=a&s=1&t=2");
    expect(clean("https://www.amazon.co.uk/dp/B0?ref=a_1&pd_rd_r=2&th=1&tag=me")).toBe("https://www.amazon.co.uk/dp/B0?th=1&tag=me");
    expect(clean("https://www.instagram.com/p/a/?igsh=abc==")).toBe("https://www.instagram.com/p/a/");
    expect(clean("https://www.facebook.com/a?__cft__[0]=b&__tn__=c&id=1")).toBe("https://www.facebook.com/a?id=1");
    for (const text of ["https://a.com/?si=1&s=2&t=3&igsh=4&trk=5", "https://notyoutube.com/?si=1", "https://amazon.example.com/?crid=1", "https://youtube.com.example.org/?si=1"]) expect(clean(text)).toBe(text);
    expect(cleanLinks("https://amazon.de/a?ref=b https://a.com/?ref=c").parameters.map((p) => [p.id, p.site, p.removed])).toEqual([
      ["amazon:ref", "Amazon", true],
      ["ref", undefined, false],
    ]);
  });

  it("stays quick on a long text, and on one that is made to be slow", () => {
    const started = performance.now();
    cleanLinks("https://a.com/?a=" + "&b=1;c=é#".repeat(50_000));
    expect(cleanLinks("| see _https://a.com/x|y?utm_source=x&b=(1)_ and \n".repeat(20_000)).links).toBe(20_000);
    cleanLinks("https://a.com/?" + "&utm_source=(".repeat(50_000));
    cleanLinks("a.".repeat(200_000) + "_ ".repeat(100_000) + "www.www.".repeat(50_000));
    cleanLinks("|https://a.com/|b_".repeat(30_000));
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe("stripTracking", () => {
  it.each([
    "utm_id", "utm_source_platform", "utm_creative_format", "gclid", "gbraid", "wbraid", "dclid", "gad_source", "srsltid", "_gl", "fbclid", "igshid", "msclkid", "twclid", "ref_src",
    "ttclid", "li_fat_id", "epik", "ScCid", "rdt_cid", "vmcid", "yclid", "ysclid", "_hsenc", "_hsmi", "__hstc", "hsCtaTracking", "hsa_cam", "mc_cid", "mc_eid", "_kx", "mkt_tok",
    "oly_enc_id", "vero_id", "__s", "mtm_campaign", "matomo_source", "pk_kwd", "piwik_campaign",
  ])("removes %s", (name) => expect(stripTracking(`https://a.com/p?id=7&${name}=x`)).toBe("https://a.com/p?id=7"));

  it.each(["id", "q", "page", "v", "t", "s", "si", "tag", "ref", "source", "campaign", "var", "adid", "rtid", "lang", "token", "sid", "_", "utm"])("keeps %s", (name) =>
    expect(stripTracking(`https://a.com/p?${name}=x`)).toBe(`https://a.com/p?${name}=x`));

  it("throws on something that is not an address", () => {
    expect(() => stripTracking("a.com/?utm_source=x")).toThrow(TypeError);
  });
});
