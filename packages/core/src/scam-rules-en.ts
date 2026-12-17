/**
 * What scam messages ask for and how they push, for messages in English. The rules are data, so another language only
 * needs a file like this one. `patterns` are parts of regular expressions, matched without regard to capitals; a space
 * stands for any white space, and {gap} for up to 60 characters of the same sentence.
 *
 * The signs follow these public advice pages, all read 2026-12-17. The wording and the patterns are our own.
 * - Stop! Think Fraud (UK government): how to spot a fake text message, a phishing email and phone fraud
 * - National Cyber Security Centre (UK): how to spot a scam email, text message or call
 * - Citizens Advice (England): check if something might be a scam
 */
export type ScamRuleId = "pressure" | "threat" | "secret-data" | "payment" | "new-number" | "prize" | "parcel" | "secrecy" | "remote";

export interface ScamRule {
  id: ScamRuleId;
  title: string;
  /** One plain sentence. */
  why: string;
  /** "weak" signs are common in ordinary messages too. */
  tone: "strong" | "weak";
  patterns: string[];
  /** The sign does not count when this stands shortly before it ("never share your code"). */
  unless?: string;
}

const APOS = "['’]?";
const DATA = `(?:(?<!(?:door|gate|entry|wi-?fi|discount|promo|booking|tracking|post|zip|dress|voucher|qr|bar|area|country|source|error|reference) )codes?|one[- ]time (?:code|passcode|password)|pass ?codes?|pass ?words?|pin(?: number)?|card (?:number|details)|cvv|security (?:number|code)|bank (?:details|account)|account (?:number|details)|log ?in details|(?:seed|recovery) phrase|social security number|national insurance number)`;
const ACCOUNT = "(?:account|card|access|profile|membership|subscription|mailbox|wallet|apple id|netflix|paypal|online banking)";

export const SCAM_RULES: ScamRule[] = [
  {
    id: "pressure",
    title: "It puts you under time pressure",
    why: "A deadline is meant to make you act before you have checked the story.",
    tone: "weak",
    unless: "(?:not|nothing|no|isn['’]?t)",
    patterns: [
      "\\burgent(?:ly)?\\b(?! care)",
      "\\b(?:act|respond|reply|send|call|click|tap|pay|verify|confirm|update|log ?in|sign ?in)\\b{gap}\\b(?:immediately|right away|right now|straight away|within (?:the next )?\\d{1,2} ?(?:hours?|hrs?|h|minutes?|mins?))\\b",
      "\\bwithin (?:the next )?\\d{1,2} ?(?:hours?|hrs?|minutes?|mins?)\\b{gap}\\b(?:or|otherwise|to avoid|to prevent|to keep)\\b",
      "\\bact (?:now|fast|quickly)\\b",
      "\\b(?:final|last) (?:notice|warning|reminder|chance|attempt)\\b",
      "\\b(?:expires?|ends?) (?:today|tonight|in \\d{1,2} (?:hours?|minutes?))\\b",
      "\\b(?:as soon as|the moment) you (?:read|see|get) this\\b",
    ],
  },
  {
    id: "threat",
    title: "It threatens you with a loss",
    why: "The fear of a closed account, a fine or the police is used to stop you from thinking it over.",
    tone: "strong",
    patterns: [
      `\\b${ACCOUNT}\\b{gap}\\b(?:(?:has been|have been|is|was|are|will be|being) (?:temporarily |permanently )?(?:suspended|locked|restricted|limited|closed|blocked|deactivated|frozen|terminated|disabled|deleted|put on hold|on hold))\\b`,
      `\\b(?:we|we${APOS}ve|we have)\\b{gap}\\b(?:suspended|locked|restricted|limited|blocked|frozen|disabled) your\\b`,
      "\\bto (?:avoid|prevent|stop) (?:(?:a|an|any|the|your|further|being|account|immediate) ){0,3}(?:suspension|closure|suspended|closed|legal action|prosecution|prosecuted|penalty|penalties|fines?|arrest(?:ed)?|deactivation|charges?|charged|interruption|disconnection)\\b",
      "\\b(?:legal action|court proceedings|arrest warrant|warrant for your arrest|bailiffs?|debt collectors?)\\b",
      "\\b(?:unusual|suspicious|unauthori[sz]ed) (?:activity|sign-?in|log-?in|transaction|payment|access)\\b{gap}\\b(?:click|tap|verify|confirm|call|log ?in|https?:|www\\.)",
    ],
  },
  {
    id: "secret-data",
    title: "It asks for a code, a password or card details",
    why: "A code or PIN is a key to your account, and no bank or company needs you to send it.",
    tone: "strong",
    unless: "(?:never|not|don['’]?t|won['’]?t|nobody|no one|without)",
    patterns: [
      `\\b(?:send|give|tell|share|text|forward|read|reply with|provide|submit)\\b(?: (?:me|us|it|back|over|out))?{gap}\\b${DATA}\\b`,
      `\\b(?:confirm|verify|update|enter|validate|re-?enter)\\b (?:(?:your|the|all|full|billing|payment|personal) ){1,3}${DATA}\\b`,
      "\\b(?:confirm|verify|update|validate) your (?:identity|personal (?:details|information|data)|billing (?:details|information|address)|payment (?:details|information|method)|account|information|details)\\b",
      `\\bwhat(?:${APOS}s| is) (?:your|the) ${DATA}\\b`,
    ],
  },
  {
    id: "payment",
    title: "It wants money in a way that is hard to get back",
    why: "Gift cards, crypto and transfers cannot easily be reversed, so a request for them deserves a call to the person first.",
    tone: "strong",
    unless: "(?:never|not|don['’]?t|won['’]?t)",
    patterns: [
      "\\b(?:buy|purchase|get|pick up|send|need|pay (?:by|with|in|using))\\b{gap}\\b(?:gift ?cards?|(?:itunes|google play|steam|amazon|apple) (?:gift )?(?:cards?|vouchers?))\\b",
      "\\bscratch(?: off)? the (?:back|code|card|silver)\\b",
      "\\b(?:send|pay|deposit|transfer|invest|buy)\\b{gap}\\b(?:bitcoins?|btc|crypto(?:currency)?|usdt|ethereum|tether)\\b",
      "\\b(?:bitcoins?|btc|crypto|usdt) (?:wallet|address|atm)\\b",
      "\\b(?:western union|moneygram)\\b",
      "\\b(?:transfer|move|send|wire)\\b (?:(?:me|us|the|your|some|all|over) ){0,3}(?:money|funds|savings|balance|cash)\\b",
      "\\b(?:can|could|would) you (?:please )?(?:send|transfer|lend|pay|wire)\\b (?:(?:me|for|it|this|that|the|a|bill) ){0,3}(?:[£$€] ?)\\d",
      "\\b(?:safe|secure|holding) account\\b",
    ],
  },
  {
    id: "new-number",
    title: "It tells a story about a new number or a broken phone",
    why: "Strangers use this story to pass as a child or a friend, so call the old number first.",
    tone: "strong",
    patterns: [
      "\\b(?:this is|here is|here['’]?s|it['’]?s|i have|i['’]?ve got|i got|using|from) (?:my|a) (?:new|temporary|different|friend['’]?s) (?:number|phone|mobile)\\b",
      "\\bmy new number\\b",
      "\\b(?:my|the) (?:old )?(?:phone|mobile|cell) (?:is |was |has |just |got ){0,2}(?:broke|broken|smashed|lost|stolen|cracked|fell|dropped|damaged|not working)\\b{gap}",
      "\\b(?:lost|broke|dropped|smashed|damaged) my (?:phone|mobile|cell)\\b",
      "\\b(?:save|use) this (?:new )?number\\b",
      "\\bdelete (?:the|my) old (?:one|number)\\b",
    ],
  },
  {
    id: "prize",
    title: "It promises a prize, a refund or easy money",
    why: "Money you did not expect is the bait, and the link or the form is where you lose some.",
    tone: "strong",
    patterns: [
      "\\byou(?:['’]?ve| have)? (?:just )?(?:been (?:selected|chosen|shortlisted)|won|are (?:a|our|the) (?:lucky )?winner)\\b",
      "\\byou (?:are|were|have been) (?:the |our |a )?(?:lucky |randomly )?(?:winner|selected)\\b",
      "\\bclaim (?:your|the|a|it|this)\\b{gap}\\b(?:prize|reward|refund|gift|voucher|rebate|compensation|bonus|winnings|money)\\b",
      "\\b(?:owed|due|eligible for|entitled to|qualify for)\\b (?:(?:a|an|the|your|tax|council) ){0,3}(?:refund|rebate|compensation|grant|payout|payment of)\\b",
      "\\b(?:earn|make)\\b (?:up to )?[£$€] ?\\d[\\d,.]*{gap}\\b(?:a|per|every|each) (?:day|week|hour)\\b",
      "\\b(?:guaranteed|risk-free) (?:returns?|profits?|income|loan|win)\\b",
    ],
  },
  {
    id: "parcel",
    title: "It asks for a parcel fee or your address again",
    why: "A small fee for a parcel is used to get your card details, so look up the parcel in the shop's or courier's own app.",
    tone: "strong",
    unless: "(?:no|without|free)",
    patterns: [
      "\\b(?:parcel|package|delivery|shipment|item|letter)\\b{gap}\\b(?:(?:unpaid|outstanding|small|customs|shipping|postage|redelivery|handling|release|import) (?:customs |shipping |delivery )?(?:fee|fees|charge|charges|duty|payment|postage)|fee of|charge of)",
      "\\b(?:pay|settle)\\b{gap}\\b(?:fee|charge|customs|postage|duty)\\b{gap}\\b(?:parcel|package|delivery|shipment|deliver|release|redeliver(?:y)?)\\b",
      "\\b(?:parcel|package|delivery|shipment)\\b{gap}\\b(?:incomplete|incorrect|invalid|wrong|missing|unclear) (?:house |street |postal |delivery )?(?:number|address|details|information|postcode|zip code)\\b",
      "\\b(?:reschedule|rebook|redelivery|release)\\b{gap}(?:https?:|www\\.|\\bfee\\b)",
    ],
  },
  {
    id: "secrecy",
    title: "It asks you to keep it secret",
    why: "Somebody who wants you to tell nobody is afraid that the other person would spot the scam.",
    tone: "strong",
    patterns: [
      "\\b(?:don['’]?t|do not|never|please don['’]?t) (?:tell|mention (?:this|it) to|inform|speak to|talk to|call) (?:anyone|anybody|any one|the bank|your bank|bank staff|the police|your (?:family|husband|wife|partner|children|son|daughter)|mum|mom|dad)\\b(?!{gap}\\b(?:pin|password|passcode|code)\\b)",
      "\\bkeep (?:this|it) (?:a secret|secret|confidential|quiet|private|between us|between you and me|to yourself)\\b",
      "\\b(?:this|it) (?:must|has to|should) (?:stay|remain|be kept) (?:a secret|secret|confidential|private|between us)\\b",
    ],
  },
  {
    id: "remote",
    title: "It wants you to install a program for remote access",
    why: "With such a program a stranger can see your screen and use your device, including your bank.",
    tone: "strong",
    unless: "(?:never|not|don['’]?t)",
    patterns: [
      "\\b(?:install|download|open|get|run|use|start)\\b{gap}\\b(?:anydesk|teamviewer|quicksupport|quick support|ultraviewer|rustdesk|screenconnect|logmein|zoho assist|airdroid|remote (?:access|support|desktop|control))\\b",
      "\\b(?:give|allow|grant|need|gain)\\b{gap}\\b(?:remote )?(?:access to|control of) your (?:computer|pc|laptop|phone|device|screen)\\b",
      "\\bshare your screen\\b",
    ],
  },
];

/** Ordinary words that are often written with a digit or a sign in them, to pass a filter. */
export const DISGUISED_WORDS = "account password login click verify security urgent delivery parcel package payment refund bank transfer code confirm support update invoice".split(" ");
