/**
 * Short lists the link checker compares an address with. They were written by hand for this page and are not complete.
 * A name is in the first list only because many people know it and would notice it in an address. It says nothing good
 * or bad about the company.
 */

export interface KnownDomain {
  /** The name people look for, without the ending. */
  name: string;
  /** Domains that are not a copy of the name. The first one is shown. */
  domains: string[];
  /**
   * "near" when the name is one letter away from an ordinary word ("binance" and "finance"), so only look-alike spellings
   * count. "is" when it is a word itself ("apple"), so it counts in front of another domain only with its ending.
   */
  word?: "near" | "is";
}

const known = (line: string, word?: KnownDomain["word"]): KnownDomain[] =>
  line
    .trim()
    .split(/\s+/)
    .map((entry) => {
      const domains = entry.split(",");
      return { name: domains[0]!.split(".")[0]!, domains, ...(word ? { word } : {}) };
    });

export const KNOWN_DOMAINS: KnownDomain[] = [
  // Mail, chat, shops and services
  ...known(`google.com,google.dev,google.org youtube.com,youtube-nocookie.com gmail.com facebook.com instagram.com whatsapp.com,whatsapp.net messenger.com amazon.com microsoft.com,microsoft.net icloud.com
    outlook.com office365.com linkedin.com tiktok.com snapchat.com telegram.org netflix.com spotify.com paypal.com,paypal.me aliexpress.com airbnb.com dropbox.com docusign.com,docusign.net
    wetransfer.com github.com,github.io wikipedia.org pinterest.com twitter.com reddit.com walmart.com steampowered.com steamcommunity.com roblox.com,robloxlabs.com`),
  ...known("ebay.com yahoo.com adobe.com temu.com shein.com", "near"),
  ...known("apple.com booking.com discord.com signal.org zoom.us", "is"),
  // Banks, cards and payments
  ...known(`barclays.co.uk santander.com mastercard.com americanexpress.com bankofamerica.com wellsfargo.com capitalone.com lloydsbank.com natwest.com coinbase.com metamask.io westernunion.com moneygram.com`),
  ...known("hsbc.com citibank.com revolut.com binance.com klarna.com", "near"),
  ...known("chase.com visa.com kraken.com stripe.com wise.com", "is"),
  // Parcels
  ...known("royalmail.com deutschepost.de canadapost.ca auspost.com.au postnl.nl"),
  ...known("dhl.com,dhl.de fedex.com usps.com dpd.com evri.com", "near"),
  ...known("ups.com", "is"),
];

/** Services that make a short address for a longer one. */
export const SHORTENERS = new Set(
  "bit.ly t.co tinyurl.com goo.gl ow.ly is.gd v.gd buff.ly cutt.ly rebrand.ly rb.gy shorturl.at tiny.cc t.ly s.id lnkd.in fb.me trib.al dlvr.it qrco.de bl.ink x.gd short.gy tiny.one soo.gd urlz.fr amzn.to".split(" "),
);

/**
 * Endings of two parts, so that "shop.example.co.uk" gives "example.co.uk". The full list of endings (the Public Suffix
 * List) is not used; a country ending after one of these words counts as one ending, and the rest is listed.
 */
export const SECOND_LEVEL = new Set("com co org net gov edu ac mil".split(" "));
export const MORE_ENDINGS = new Set(
  "or.jp ne.jp go.jp or.kr go.kr re.kr or.at gv.at gob.mx gob.es gob.ar gob.cl gouv.fr gub.uy me.uk ltd.uk plc.uk nhs.uk police.uk sch.uk id.au asn.au gen.tr bel.tr k12.tr nom.br art.br firm.in gen.in ind.in web.id my.id or.id go.id sch.id in.th go.th or.th web.za school.nz geek.nz govt.nz iwi.nz maori.nz".split(" "),
);

/** Hosts that give everybody a free address in front of their own name, so the part in front says whose page it is. */
export const SHARED_HOSTS = new Set(
  ("github.io gitlab.io pages.dev workers.dev web.app firebaseapp.com vercel.app netlify.app herokuapp.com onrender.com glitch.me replit.app blogspot.com wordpress.com wixsite.com weebly.com " +
    "myshopify.com azurewebsites.net cloudfront.net s3.amazonaws.com r2.dev webflow.io framer.website duckdns.org ngrok.io ngrok-free.app").split(" "),
);

/** Endings of files that run something or install a program. */
export const PROGRAM_FILES = new Set("exe msi msix appx scr com bat cmd ps1 vbs hta lnk jar apk xapk dmg pkg deb rpm iso img".split(" "));
