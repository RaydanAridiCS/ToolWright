import { describe, expect, it } from "vitest";
import { STOCK_PHRASES } from "../src/ai-stock-phrases";
import { findWritingSigns, looksEnglish, type SignRule } from "../src/ai-writing-signs";

/** The marked pieces of text for one rule. */
const found = (text: string, rule: SignRule) => findWritingSigns(text).signs.filter((s) => s.rule === rule).map((s) => text.slice(s.index, s.index + s.length));
const none = (text: string) => expect(findWritingSigns(text).signs.map((s) => [s.rule, text.slice(s.index, s.index + s.length)]), text).toEqual([]);

describe("leftovers", () => {
  it("citation codes, but not ordinary brackets", () => {
    expect(found("The sky is blue :contentReference[oaicite:0]{index=0} and wide turn0search0turn2view1.", "citation")).toEqual([":contentReference[oaicite:0]{index=0}", "turn0search0turn2view1"]);
    expect(found("One【4†source】 two \uE200cite\uE202turn0search1\uE201 three [cite: 3, 12] four citeturn0news4", "citation")).toHaveLength(4);
    none("In turn 0 search box 0 stayed empty. 【注意】 See [4] and [cite the author].");
  });

  it("link tags of chat tools, but not of a newsletter", () => {
    expect(found("https://example.com/a?id=1&utm_source=chatgpt.com and https://example.com/?utm_source=openai#top", "link-tag")).toEqual(["&utm_source=chatgpt.com", "?utm_source=openai"]);
    none("https://example.com/?utm_source=newsletter https://example.com/?utm_source=chatgpt.com.example.org");
  });

  it("sentences an assistant says about itself, but not a person who works on AI", () => {
    for (const text of [
      "As an AI language model, I do not have opinions.",
      "As an AI assistant I can do that.",
      "As of my last knowledge update, the shop was open.",
      "I'm sorry, but I can’t assist with that request.",
      "Would you like me to turn this into a table?",
      "Let me know if you'd like me to adjust the tone.",
      "Certainly! Here is a draft.",
      "Here’s a more concise version of your email:",
    ]) expect(found(text, "chat-sentence"), text).toHaveLength(1);
    none("As an AI researcher, I disagree.");
    none("As of my last visit, the shop was open.");
    none("I'm sorry, but I can't come on Friday.");
    none("Would you like me to pick you up?");
    none("She said: sure, here is the key. Here is the latest version of the bus timetable.");
  });

  it("unfilled placeholders, but not notes, links and forum tags", () => {
    expect(found("Dear [Recipient Name], I am [Your Name] from [insert company]. Call [Phone Number]. INSERT_SOURCE_URL", "placeholder")).toEqual(["[Recipient Name]", "[Your Name]", "[insert company]", "[Phone Number]", "INSERT_SOURCE_URL"]);
    none("He wrote that he was their [sic] friend. [Applause] He used [your own] words.");
    none("[Your account](/account), [url]example.com[/url], [email]a@example.com[/email], insert_row(3)");
  });

  it("Markdown marks, but not sums, hashtags and number signs", () => {
    expect(found("## Summary\nThis is **very important**. See [the page](https://example.com/a).\n```js\nx\n```", "markdown")).toEqual(["##", "**very important**", "[the page](https://example.com/a)", "```js", "```"]);
    none("2 ** 3 ** 4 is big. 2**3**4 too. #1 in sales, #spring\n# a comment in a script\nf**k that, he said, and sh** happens");
  });
});

describe("hidden characters", () => {
  it("come from the Hidden Character Finder, and ones that belong there are left out", () => {
    const { signs, counts } = findWritingSigns("An invo\u200Bice for 40\u00A0euros.");
    expect(signs.map((s) => [s.group, s.hidden?.label])).toEqual([["hidden", "ZWSP"], ["hidden", "NBSP"]]);
    expect(counts).toEqual({ leftover: 0, hidden: 2, style: 0 });
    none("A family \u{1F468}\u200D\u{1F469}\u200D\u{1F467} and caf\u00E9 – “quoted”…");
  });
});

describe("stock phrases", () => {
  it.each(STOCK_PHRASES.map((p) => [p.phrase, p] as const))("%s is found by its own entry", (phrase, { tip }) => {
    for (const text of [`We say ${phrase}, of course.`, phrase[0]!.toUpperCase() + phrase.slice(1).replace(/'/g, "’").replace(" ", "\n") + ", so."]) {
      const sign = findWritingSigns(text).signs.find((s) => s.rule === "phrase");
      expect(sign, text).toMatchObject({ group: "style", tip });
    }
    expect(tip).toMatch(/^[A-Z].*\.$/);
  });

  it("leaves the same words alone when a person means them", () => {
    for (const text of [
      "The tapestry hung on the wall of the rich merchant.",
      "He read from the Old Testament.",
      "The landscape of northern Wales is green.",
      "Navigate to the settings and unlock the door.",
      "She plays a role in the school play.",
      "It is important to the team. Note that the date has changed.",
      "My conclusion, in short, is no.",
      "They set the stage before the concert.",
      "He is not only tall.",
      "It's not just raining.",
      "The mark on the table will not go away.",
      "I hope this reaches you before Monday.",
      "The delver of the mine was old.",
    ]) none(text);
  });

  it("does not match inside a word", () => none("The trackrecord says nothing, and neither does multifacetedness."));
});

describe("patterns", () => {
  it("three openings in a row, but not two, and not just 'the' or 'I'", () => {
    const text = "Additionally, it rains. Additionally, it snows. Additionally, it is cold. We stay in.";
    const [sign] = findWritingSigns(text).signs;
    expect(sign).toMatchObject({ rule: "openings", index: 0, length: "Additionally".length, title: "3 sentences in a row start the same way" });
    expect(found("The team won. The team sang. The team went home.", "openings")).toEqual(["The team"]);
    none("Additionally, it rains. Additionally, it snows. We stay in.");
    none("I got up. I had tea. I left. The bus was late. The driver was not. The end.");
    none("Milk\nMilk\nMilk\n\n- Bread and butter\n- Bread and jam\n- Bread and cheese");
  });

  it("six sentences of nearly the same length, but not five or a normal mix", () => {
    const even = ["Our shop opens at eight on every working day.", "Fresh bread comes out of the oven before noon.", "People from the village like to wait outside early.", "My sister takes the orders and writes them down.", "Some regular guests bring their own paper bags along.", "After lunch we clean the counter and the floor."];
    const sign = findWritingSigns(even.join(" ")).signs.find((s) => s.rule === "even-lengths");
    expect(sign).toMatchObject({ title: "6 sentences of almost the same length", why: "The 6 sentences up to here have 9 words each." });
    expect(found(even.join(" "), "even-lengths")).toEqual(["floor."]);
    none(even.slice(0, 5).join(" "));
    none([...even.slice(0, 4), "Nobody minds.", ...even.slice(4)].join(" "));
  });

  it("many long dashes for the length of the text, but not two, a dialogue or a range", () => {
    const many = "The plan — if it was one — failed. We left — too late.";
    expect(found(many, "dashes")).toEqual(["—", "—", "—"]);
    none("The plan — if it was one — failed.");
    none("— Hello.\n— Good morning.\n— Are you well?\nOpen 9–5, pages 3–7, 2019–2021, 4–6.");
    none(`${many} ${"The rest of this long letter has no dash in it at all. Nor here, I think. ".repeat(20)}`.replace(/(Nor here)/g, (m, _w, i: number) => (i % 2 ? m : "None")));
  });

  it("lists of three in a long text, each at its place", () => {
    const line = "They sell apples, pears, and nuts here (or do they?)\n";
    const { signs } = findWritingSigns(line.repeat(150_000));
    const lists = signs.filter((s) => s.rule === "threes");
    expect(lists).toHaveLength(150_000);
    expect(lists[149_999]).toMatchObject({ index: line.length * 149_999, length: "They sell apples, pears, and nuts".length });
  });
  it("many lists of three, but not one, and not a list of four", () => {
    expect(found("It is fast, simple, and cheap. You get calm, clear, and honest advice. Plan, build, and test with us.", "threes")).toEqual(["It is fast, simple, and cheap", "You get calm, clear, and honest", "Plan, build, and test"]);
    none("It is fast, simple, and cheap. Bring bread, milk, eggs, and tea. Pack socks, shirts, shoes, and a coat. Ann, Bob, Cem, and Dee came.");
  });
});

describe("the result", () => {
  it("is empty for an ordinary text", () => {
    none("");
    none("Hi Tom,\n\nthanks for the photos. The one by the lake made me laugh. Did you really swim in that? I'd have frozen.\n\nWe're free on Saturday after three, if the car starts. Otherwise Sunday.\n\nSee you,\nMia");
  });

  it("never has overlapping signs, and the stronger group wins", () => {
    const text = "As an AI language model, I delve into **a rich tapestry of** ideas\u200B [Your Name]. In conclusion, it\u00A0is fast, simple, and cheap.";
    const { signs, counts } = findWritingSigns(text);
    for (let i = 1; i < signs.length; i++) expect(signs[i]!.index).toBeGreaterThanOrEqual(signs[i - 1]!.index + signs[i - 1]!.length);
    expect(counts).toEqual({ leftover: 3, hidden: 2, style: 2 });
  });

  it("says when a text does not look English", () => {
    expect(looksEnglish("The bus was late and it was cold, so we went back to the house and made tea for the two of us before the rain began.")).toBe(true);
    expect(looksEnglish("Der Bus kam zu spät und es war kalt, also gingen wir zurück ins Haus und kochten Tee, bevor der Regen anfing und der Abend kam.")).toBe(false);
    expect(looksEnglish("Автобус опоздал, было холодно, и мы вернулись домой, чтобы выпить чаю до начала дождя.")).toBe(false);
    expect(looksEnglish("Guten Tag")).toBe(true);
  });

  it("copes with a very long text", () => {
    const start = Date.now();
    const text = "It is important to note that the team — as ever — plans, builds, and tests. We delve into it. ".repeat(8_000);
    expect(findWritingSigns(text).counts.style).toBeGreaterThan(20_000);
    findWritingSigns("a ".repeat(300_000));
    findWritingSigns("[".repeat(100_000) + "*".repeat(100_000) + "a, ".repeat(50_000));
    findWritingSigns("a".repeat(400_000));
    expect(Date.now() - start).toBeLessThan(15_000);
  });
});
