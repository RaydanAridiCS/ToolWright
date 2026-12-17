import { describe, expect, it } from "vitest";
import { checkMessage, type MessageSignId } from "../src/scam-message";
import { SCAM_RULES } from "../src/scam-rules-en";

const ids = (text: string) => [...new Set(checkMessage(text).signs.map((s) => s.id))].sort();
const marked = (text: string, id: MessageSignId) => checkMessage(text).signs.filter((s) => s.id === id).map((s) => text.slice(s.index, s.index + s.length));

/** Invented messages in the style of common scams. Every address is on a reserved domain. */
const SCAMS: [string, MessageSignId[]][] = [
  ["ParcelPost: your package is on hold because of an unpaid customs fee of £1.99. Pay within 24 hours: http://parcelpost.example/pay", ["link", "parcel", "pressure"]],
  ["We could not deliver your parcel due to an incomplete house number. Update your address: https://dhl.redelivery.example/a1", ["link", "parcel"]],
  ["Hi Mum, I dropped my phone in the sink. This is my new number, can you text me when you see this?", ["new-number"]],
  ["hi dad its me, my phone is broken so im using a friends phone. can you send me £850 for a bill, i will pay you back tomorrow", ["new-number", "payment"]],
  ["Your account has been suspended due to unusual activity. Verify your identity at https://secure-bank.example/login to avoid closure.", ["secret-data", "threat"]],
  ["EXAMPLE BANK: a payment of £499 was attempted. If this was NOT you, call now and read us the code we just sent you.", ["secret-data"]],
  ["Congratulations! You have been selected to receive a £500 voucher. Claim your prize now: bit.ly/3example", ["link", "prize"]],
  ["You are owed a tax refund of £276.40. Submit your card details here: https://tax-refund.example/claim", ["prize", "secret-data"]],
  ["I'm in a meeting and need a favour. Please buy 5 gift cards and scratch off the back, then send me the codes. Keep this between us.", ["payment", "secrecy", "secret-data"]],
  ["This is Microsoft support. Your computer has a virus. Download AnyDesk and give us access to your computer.", ["remote"]],
  ["Police notice: there is a warrant for your arrest. Pay the fine in bitcoin today to avoid arrest.", ["payment", "threat"]],
  ["Your bank account is at risk. Move your money to the safe account we opened for you and do not tell the bank.", ["payment", "secrecy"]],
  ["FINAL NOTICE: your Netflix membership will be deactivated. Update your payment details: https://netflix.com.renew.example/", ["link", "pressure", "secret-data", "threat"]],
  ["Earn up to $400 per day from home! Guaranteed profit, no experience. Deposit 0.01 BTC to start.", ["payment", "prize"]],
  ["Dear customer your P a y P a l acc0unt is limited. L\u043egin now http://203.0.113.7/pp", ["disguised", "link", "spaced-name", "threat"]],
  ["Hello, we tried to reach you. Confirm your one-time passcode immediately or your card will be blocked.", ["pressure", "secret-data", "threat"]],
  ["Grandma it's me. I had an accident and need money for a lawyer. Please wire the money and don't tell mum.", ["payment", "secrecy"]],
  ["Your wal\u200Blet needs an update. Enter your recovery phrase at https://metamask-help.example/restore", ["hidden", "link", "secret-data"]],
  ["Urgent! Your electricity will be cut off tonight. Call us immediately and pay by Google Play gift card, send the card to this number.", ["payment", "pressure"]],
  ["V\u{1F170}\uFE0FRIFY your 🅰️cc⭕unt: your apple id has been locked. https://example.net@203.0.113.9/id", ["disguised", "link", "threat"]],
];

/** Invented ordinary messages, with the signs they may show. */
const ORDINARY: [string, MessageSignId[]][] = [
  ["Your parcel will arrive on Tuesday between 10:00 and 12:00. Track it in the app.", []],
  ["We tried to deliver your parcel today, but you were out. It is at the shop on the corner until Friday.", []],
  ["Your order 48213 has shipped. Delivery fee: free. Thank you for shopping with us.", []],
  ["Your code is 482913. Never share this code with anyone, not even our staff.", []],
  ["Example Bank: we will never ask for your PIN or password. If in doubt, call the number on your card.", []],
  ["Your statement for November is ready. Log in to the app to see it.", []],
  ["We are closing our branch on High Street on 12 March. Your account stays the same.", []],
  ["Your refund of £24.99 for the shoes was sent to your card today.", []],
  ["Hi Mum, home by six. Can you put the oven on?", []],
  ["Hey, are we still on for Saturday? I can bring the salad and some bread.", []],
  ["The door code is 4471, then second floor on the left.", []],
  ["Can you send me the wifi password again? Sorry, I lost the note.", ["secret-data"]],
  ["Reminder: dentist on Thursday at 9:30. Reply C to confirm or call us to change it.", []],
  ["Don't tell anyone, but we're throwing Sam a party on the 20th!", ["secrecy"]],
  ["Thanks for the gift card, I bought a lovely scarf with it.", []],
  ["Your library books are due back on 3 January. You can renew them online: https://library.example.org/renew", []],
  ["Car is ready, total is £180. We are open until 5:30, card or cash is fine.", []],
  ["Your subscription renews on 1 February for £7.99. You can cancel any time in your settings.", []],
  ["School closes at noon tomorrow because of the snow. Please pick up your child on time.", []],
  ["Meeting moved to 3 pm, same room. Slides are at https://intranet.example.com/slides/q4", []],
  ["Not urgent: could you water the plants while we are away? The key is with Ann.", []],
];

describe("twenty invented scam messages", () => {
  it.each(SCAMS)("%s", (text, expected) => expect(ids(text)).toEqual([...expected].sort()));
});

describe("twenty ordinary messages", () => {
  it.each(ORDINARY)("%s", (text, allowed) => expect(ids(text)).toEqual(allowed));
  it("show few signs or none", () => expect(ORDINARY.filter(([text]) => ids(text).length).length).toBeLessThanOrEqual(3));
});

describe("tricks in the writing", () => {
  it("finds letters made of symbols and digits, and says what they read", () => {
    const { signs } = checkMessage("Your 🅰️cc⭕unt and p4ssw0rd, 𝗮𝗰𝗰𝗼𝘂𝗻𝘁, Ⓛⓞⓖⓘⓝ, c1ick");
    expect(signs.map((s) => s.why.split('"')[1])).toEqual(["account", "password", "account", "login", "click"]);
  });
  it("still reads the sentence around a disguised word", () => {
    for (const text of ["Your acc0unt will be blocked", "Your \u0430ccount will be blocked"]) expect(ids(text), text).toEqual(["disguised", "threat"]);
    expect(marked("Your acc0unt will be blocked", "threat")).toEqual(["will be blocked"]);
  });
  it("leaves emoji, numbers and codes alone", () => {
    for (const text of ["So happy🙂 see you❤️ soon", "Flight BA2490, seat 14C, gate B32", "Room 101 at 10am, 5x larger", "Great👍thanks", "1️⃣ first 2️⃣ second", "🇬🇧 🇩🇪", "Vitamin B12 and H2O", "ann@example.com", "It costs $45 or 45€", "Café für Zoë"]) expect(ids(text), text).toEqual([]);
  });
  it("finds names with gaps, but not the plain name or ordinary words", () => {
    expect(marked("Your N.e.t.f.l.i.x and Pay-Pal and A m a z o n", "spaced-name")).toEqual(["N.e.t.f.l.i.x", "Pay-Pal", "A m a z o n"]);
    for (const text of ["Netflix and PayPal", "I'll pay Pal back", "a b c d e", "Net sales were flat"]) expect(marked(text, "spaced-name"), text).toEqual([]);
  });
});

describe("rules", () => {
  it("do not count a warning against the same thing", () => {
    for (const text of ["We never ask you to share your password.", "Do not send your PIN to anyone.", "Don't tell anyone your PIN.", "Never install AnyDesk when a stranger calls.", "Do not buy gift cards for a caller."]) expect(ids(text), text).toEqual([]);
  });
  it("each have one plain sentence", () => {
    for (const r of SCAM_RULES) {
      expect(r.why).toMatch(/^[A-Z][^.!?]*\.$/);
      expect(r.title).not.toMatch(/[.!]$/);
    }
  });
});

it("gives links with their signs, and signs that do not overlap", () => {
  const { signs, links, english } = checkMessage(SCAMS[12]![0]);
  expect(links.map((l) => [l.parts.domain, l.signs[0]!.id])).toEqual([["renew.example", "known-name"]]);
  for (let i = 1; i < signs.length; i++) expect(signs[i]!.index).toBeGreaterThanOrEqual(signs[i - 1]!.index + signs[i - 1]!.length);
  expect(english).toBe(true);
  expect(checkMessage("Ihr Paket konnte nicht zugestellt werden, weil die Hausnummer fehlt. Bitte geben Sie Ihre Adresse auf der Seite noch einmal ein, damit wir liefern.").english).toBe(false);
});

it("copes with empty, long and odd input", () => {
  expect(checkMessage("")).toMatchObject({ signs: [], links: [], cut: false });
  for (const [name, text] of Object.entries({ real: SCAMS.map(([t]) => t).join("\n").repeat(150), letters: "a".repeat(300_000), spaces: " ".repeat(300_000), send: "send ".repeat(60_000), emoji: "🅰️".repeat(60_000), dots: "p.a.y.".repeat(50_000) })) {
    const start = Date.now();
    checkMessage(text);
    expect(Date.now() - start, name).toBeLessThan(6_000);
  }
  expect(checkMessage("a ".repeat(150_000)).cut).toBe(true);
  expect(checkMessage("a ").cut).toBe(false);
}, 40_000);
