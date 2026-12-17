/**
 * Phrases that chat assistants use more than most people do. This is the only place that holds them.
 *
 * The list was put together by hand for this page. Where the idea that such phrases are typical comes from, both read
 * 2026-12-17:
 * - "Delving into LLM-assisted writing in biomedical publications through excess vocabulary", arXiv 2406.07016
 * - "Signs of AI writing", a guide by Wikipedia editors, https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing
 *
 * Whole phrases only. A single ordinary word ("robust", "landscape") says too little to be marked.
 */
export interface StockPhrase {
  phrase: string;
  /** What to look for, when it is more than the phrase itself. Part of a regular expression, without capital letters. */
  match?: string;
  /** Something plainer to write, as a short sentence. */
  tip: string;
}

export const STOCK_PHRASES: StockPhrase[] = [
  // Empty openings and endings
  { phrase: "in today's fast-paced world", match: "in today['’]s (?:fast-paced|ever-changing|ever-evolving|digital|modern|rapidly (?:changing|evolving)) (?:world|age|era|landscape|environment)", tip: "Leave it out and start with your point." },
  { phrase: "in an era of", match: "in an (?:era|age) (?:of|where)", tip: "Leave it out, or name the year or the change you mean." },
  { phrase: "it is important to note that", match: "it(?: is|['’]s) (?:important|worth|crucial|essential) (?:to note|noting|to remember|to mention|mentioning) that", tip: "Leave it out. The sentence works without it." },
  { phrase: "in conclusion", match: "in conclusion,", tip: "Leave it out. The reader can see that this is the end." },
  { phrase: "when it comes to", tip: "Name the subject directly." },
  { phrase: "at the end of the day", tip: "Leave it out." },
  { phrase: "I hope this email finds you well", match: "i hope this (?:email|message|letter|note) finds you(?: well| in good health)?", tip: "Start with the reason you write." },
  { phrase: "whether you are a beginner or an expert", match: "whether you(?: are|['’]re) an? (?:[a-z-]+ ){1,4}or (?:an? )?(?:[a-z-]+ )?(?:expert|professional|pro|veteran|beginner|novice|enthusiast)", tip: "Say who the text is for." },
  { phrase: "look no further", tip: "Say what you offer." },
  { phrase: "let's dive in", match: "let['’]s (?:dive (?:in|into|deeper)|delve|explore|unpack|break it down)", tip: "Leave it out and begin." },

  // Words that sound grand
  { phrase: "delve into", match: "delv(?:e|es|ed|ing) (?:deeper )?into", tip: "Look at, study, go into." },
  { phrase: "is a testament to", match: "(?:is|are|was|were|as|stands?|serves?|being) (?:as )?(?:a|an enduring|a lasting|a powerful) (?:testament|reminder) (?:to|of)", tip: "Shows, proves." },
  { phrase: "a rich tapestry of", match: "(?:rich|vibrant|intricate|complex|diverse) (?:tapestry|mosaic) of", tip: "Say what there is: many, a mix of, several." },
  { phrase: "plays a crucial role in", match: "play(?:s|ed|ing)? an? (?:crucial|vital|pivotal|key|significant|essential|important) (?:role|part) in", tip: "Say what it does." },
  { phrase: "the ever-evolving landscape", match: "(?:ever-evolving|ever-changing|evolving|rapidly changing|dynamic|complex) landscape", tip: "Name the field and what changes in it." },
  { phrase: "navigate the complexities of", match: "navigat(?:e|es|ed|ing) the (?:complexities|challenges|intricacies|nuances|complex [a-z]+) of", tip: "Deal with, handle, understand." },
  { phrase: "unlock the potential", match: "(?:unlock|unleash|harness|tap into)(?:s|es|ed|ing)? (?:the|your|its|their) (?:full |true )?(?:potential|power)", tip: "Use, or say what gets better." },
  { phrase: "a game-changer", match: "a (?:true |real )?game[- ]changer", tip: "Say what changes and for whom." },
  { phrase: "cutting-edge technology", match: "cutting-edge (?:technolog(?:y|ies)|solutions?|tools?|techniques?|research|innovations?)", tip: "Say what is new about it." },
  { phrase: "seamlessly integrates", match: "seamless(?:ly)? (?:integrat(?:e|es|ed|ion|ing)|blend(?:s|ed|ing)?|combin(?:e|es|ed|ing)|connect(?:s|ed|ing)?)", tip: "Works with, fits into." },
  { phrase: "take it to the next level", match: "tak(?:e|es|ing) [a-z' ]{2,30} to the next level", tip: "Say what gets better and by how much." },
  { phrase: "a wide range of", match: "an? (?:wide|diverse|broad|vast) (?:range|array|variety|spectrum) of", tip: "Give a number or name two examples." },
  { phrase: "step into the world of", match: "(?:step|dive|venture|journey) into the (?:fascinating |exciting )?world of", tip: "Name the subject." },
  { phrase: "nestled in the heart of", match: "nestled (?:in|within|among|between)|in the heart of the (?:bustling|vibrant|historic)", tip: "In, near, next to." },
  { phrase: "bustling city", match: "(?:bustling|vibrant) (?:city|streets?|metropolis|hub|community|culture)", tip: "Show what is going on there." },
  { phrase: "an indelible mark on", match: "(?:indelible|lasting) (?:mark|impression) on", tip: "Say what changed." },
  { phrase: "fosters a sense of", match: "foster(?:s|ed|ing)? an? (?:sense|culture|environment|spirit) of", tip: "Creates, helps people feel." },
  { phrase: "underscores the importance of", match: "(?:underscor|highlight|emphasiz|emphasis)(?:e|es|ed|s|ing)? the (?:importance|significance|need|critical role) (?:of|for)", tip: "Say why it matters." },
  { phrase: "valuable insights into", match: "(?:valuable|actionable|deeper|key) insights? (?:into|for|about|on)", tip: "Say what was learned." },
  { phrase: "a holistic approach", match: "a (?:holistic|multifaceted|comprehensive|nuanced) (?:approach|understanding|view|guide)", tip: "Say what it covers." },
  { phrase: "paving the way for", match: "pav(?:e|es|ed|ing) the way for", tip: "Makes possible, leads to." },
  { phrase: "setting the stage for", match: "sett?(?:ing|s)? the stage for", tip: "Leads to, prepares." },
  { phrase: "stands the test of time", match: "st(?:ands?|ood) the test of time", tip: "Say how long it has lasted." },
  { phrase: "in the realm of", tip: "In." },
  { phrase: "embark on a journey", match: "embark(?:s|ed|ing)? on (?:a|an|your|this|the) (?:[a-z]+ )?journey", tip: "Start." },
  { phrase: "a beacon of hope", match: "an? beacon (?:of|for)", tip: "Say what it does for people." },
  { phrase: "where it truly shines", match: "(?:where|is where) [a-z' ]{2,30} truly shines", tip: "Say what it does well." },

  // Sentence patterns
  { phrase: "not only fast but also cheap", match: "not only [^.!?\\n]{3,80}? but also", tip: "Say both things in a plain sentence: it is this and that." },
  { phrase: "it's not just a tool, it's a partner", match: "(?:it|this|that)(?: is|['’]s) (?:not|n['’]t) (?:just|merely|only|simply) (?:about )?[^.!?\\n,;—]{2,60}(?:[,;—]| —) ?(?:it|this|that)(?: is|['’]s)", tip: "Say only what it is." },
  { phrase: "despite these challenges", match: "despite (?:these|its|the|such) challenges,", tip: "Name the challenge, or leave it out." },
  { phrase: "experts argue that", match: "(?:many |some )?(?:experts|observers|critics|studies) (?:argue|suggest|agree|have noted) that", tip: "Say who said it, with a link." },
  { phrase: "by embracing these strategies", match: "by (?:embracing|leveraging|adopting|implementing|following) (?:these|this) (?:strategies|tips|steps|practices|approach(?:es)?)", tip: "Say which step does what." },
];
