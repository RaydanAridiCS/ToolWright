import { Network } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "har-viewer",
  name: "HAR Viewer and Cleaner",
  tagline: "Look into a HAR file and take cookies and tokens out before you send it.",
  description:
    "Support asked you for a HAR file? It is a recording of everything your browser sent and received, often with the cookies that keep you signed in. See each request, find the cookies, tokens and passwords in it, and download a copy without them. The file stays on your device.",
  primaryKeyword: "har viewer",
  seoTitle: "HAR Viewer: Open and Clean a HAR File",
  seoDescription:
    "Open a HAR file in your browser, see every request, and remove cookies, tokens and passwords before you send it to support. Nothing is uploaded.",
  answer:
    "HAR Viewer and Cleaner lists the requests in a HAR file with their headers, bodies and timing. It finds cookies, authorization headers and tokens, and saves a copy in which they are replaced or removed. It knows patterns, so look through the bodies yourself too. The file is read in your browser and not uploaded.",
  category: "developer",
  keywords: ["har viewer", "har file viewer", "har cleaner", "sanitize har file", "open har file", "har analyzer"],
  icon: Network,
  howTo: [
    "Open the HAR file that you saved from the network panel of your browser.",
    "Look at the list of cookies, headers and tokens. Turn off Hide for anything that has to stay.",
    "Choose Replace or Remove, leave out hosts or bodies if you like, and press Clean the file.",
    "Open the cleaned file here, look through the bodies, and download it.",
  ],
  faq: [
    {
      question: "What is a HAR file?",
      answer: "A recording of the traffic between a browser and websites: every address, header, cookie and body, with times. It is a text file in the JSON format. Support teams ask for it because it shows what went wrong, and in which request.",
    },
    {
      question: "Why should I clean it before I send it?",
      answer: "The cookie that keeps you signed in works for anyone who has it, until it runs out or you sign out. The same is true of many tokens. After you have sent a file that was not cleaned, sign out of the site, because on most sites that ends the session.",
    },
    {
      question: "What does it find?",
      answer:
        "All cookies, authorization headers and other headers with names such as x-api-key, passwords and tokens in addresses, values in JSON, XML and forms with names such as password or access_token, and the key formats of some large providers. Each value is then looked for in the whole file, also where it has no name.",
    },
    {
      question: "What does it miss?",
      answer:
        "Names, messages, addresses and other personal data in bodies, and secrets with a name that says nothing. Values of fewer than eight characters and everyday words are hidden only where they have a name. Pictures and other files inside the recording are not searched. To be sure of the bodies, leave them all out.",
    },
    {
      question: "Can support still use the cleaned file?",
      answer: "In most cases. Addresses, status, sizes and times stay, and the same cookie has the same number everywhere, so they can still tell which requests belong to one session. If they need a certain value, turn off Hide for that one only.",
    },
    {
      question: "How large can the file be?",
      answer: "Up to 100 MB and 100,000 requests. How large a file really works depends on the memory of your device. Bodies are shown up to 200,000 characters, and as text only: pages, scripts and pictures in the recording are never run or drawn.",
    },
  ],
  nextStep: { slug: "curl-to-fetch", text: "Copied a request as cURL? Turn it into JavaScript." },
  related: ["curl-to-fetch", "http-header-explainer", "jwt-decoder", "json-formatter", "hide-private-data"],
});
