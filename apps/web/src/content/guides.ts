/**
 * Guides: longer answers to the questions people type, each linking to the tool that does the job.
 * Written and checked by the Toolwright team against how the tools actually behave; `updated` is the date of the
 * last real edit. To add one, see docs/seo.md.
 */
import { SITE } from "../lib/site";

export type GuideBlock =
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "table"; caption: string; head: string[]; rows: string[][] }
  | { type: "tool"; slug: string; text: string }
  /** A sentence ending in a link: a site path such as /guides/<slug>, or an https:// address that opens in a new tab. */
  | { type: "link"; href: string; label: string; text: string };

export interface GuideSection {
  heading: string;
  blocks: GuideBlock[];
}

export interface Guide {
  slug: string;
  /** Search title without the brand, 25-47 characters. */
  seoTitle: string;
  h1: string;
  /** Meta description, 110-160 characters. */
  seoDescription: string;
  /** Answer-first summary shown under the H1. */
  answer: string;
  /** ISO dates (YYYY-MM-DD). `updated` must change only when the content really does. */
  published: string;
  updated: string;
  /** Slugs of the tools this guide uses, in the order they are introduced. */
  tools: string[];
  sections: GuideSection[];
  faq: { question: string; answer: string }[];
}

export const GUIDES: Guide[] = [
  {
    slug: "compress-pdf-without-uploading",
    seoTitle: "How to Compress a PDF Without Uploading It",
    h1: "How to compress a PDF without uploading it",
    seoDescription: "Shrink a PDF on your own device in three steps. Learn what makes PDFs big and when to keep text or use the smallest file. Nothing is uploaded.",
    answer: "To compress a PDF without uploading it, use a tool that runs in your browser: your file is read from your disk, shrunk inside the page and saved back, and no copy goes to a server. In Toolwright's Compress PDF, choose Keep text to recompress the photos inside, or Smallest file to turn each page into a picture for the biggest saving.",
    published: "2026-10-31",
    updated: "2026-12-12",
    tools: ["compress-pdf", "split-pdf", "merge-pdf"],
    sections: [
      {
        heading: "Why most PDFs are large",
        blocks: [
          { type: "p", text: "A PDF is a container. Text and drawings take very little room, so when a PDF is large the cause is nearly always pictures: photos from a phone, scanned pages (each page is one big picture) and images pasted in from other programs. Embedded fonts add a little more." },
          { type: "p", text: "That tells you where the saving is. Making the pictures smaller shrinks the file a lot, while the text barely changes the size." },
        ],
      },
      {
        heading: "Why compressing in the browser matters",
        blocks: [
          { type: "p", text: "PDFs are often the documents you least want to hand over: contracts, tax forms, ID scans, medical letters. Many compression sites work by uploading the file to a server, shrinking it there and sending it back, which means a copy of your document exists on a machine you do not control." },
          { type: "p", text: "A browser-based tool does the work on your own device. The file never travels, so there is nothing to be stored, leaked or kept. You can check this yourself: open your browser's developer tools, switch to the Network tab and compress a file. No request carries your PDF." },
        ],
      },
      {
        heading: "How to compress a PDF in three steps",
        blocks: [
          { type: "ol", items: ["Open Compress PDF and drop your file into the box. The tool lists how much of the PDF is images.", "Choose a mode: Keep text recompresses the photos and leaves text, links and forms alone; Smallest file turns each page into a picture. Then choose By strength (Light, Balanced or Strong) or Target size (such as 200 KB, 500 KB, 1 MB or 2 MB).", "Compress and download. If the result would not be smaller, you are given your original back instead of a bigger file."] },
          { type: "tool", slug: "compress-pdf", text: "Compress a PDF now. Nothing is uploaded, and there is no sign-up or watermark." },
        ],
      },
      {
        heading: "Keep text or Smallest file?",
        blocks: [
          { type: "table", caption: "The two modes of Compress PDF", head: ["", "Keep text", "Smallest file"], rows: [["What it does", "Recompresses the JPEG photos inside the PDF", "Draws every page and saves it as a picture"], ["Text stays selectable and searchable", "Yes", "No"], ["Links, forms, bookmarks", "Kept", "Lost"], ["Typical saving", "Large if the file is photo-heavy, little if not", "Usually the largest"], ["Best for", "Documents you still need to read or fill in", "Files you only need to look at or print"]] },
          { type: "p", text: "Start with Keep text. If it saves little, the PDF probably has few JPEG photos (screenshots and exports from office programs often store images without loss, which Keep text cannot shrink), and Smallest file is the next thing to try, knowing that you give up selectable text." },
        ],
      },
      {
        heading: "Limits worth knowing",
        blocks: [
          { type: "ul", items: ["Password-protected PDFs ask for their password and are opened in your browser; the compressed copy is saved without a password.", "A digitally signed PDF can be compressed, but any change makes its signature invalid.", "Files up to 300 MB are accepted, and up to 1,000 pages for Smallest file, because a browser tab has limited memory.", "Compression is not magic: a PDF that is already small or has no images may not shrink at all."] },
          { type: "p", text: "If a file is too large to handle, split it into parts, compress each part and merge them again." },
          { type: "tool", slug: "split-pdf", text: "Split a large PDF into parts first." },
        ],
      },
    ],
    faq: [
      { question: "Is it safe to compress a PDF online?", answer: "It is as safe as the tool is private. A tool that uploads your file puts a copy on someone else's server. A tool that runs in your browser does not, and you can confirm that in your browser's Network tab." },
      { question: "Will compressing a PDF reduce its quality?", answer: "Recompressing photos lowers their quality a little, more at the Strong setting. Text and vector drawings are untouched in Keep text mode. In Smallest file mode the text becomes part of a picture." },
      { question: "Why did my PDF not get smaller?", answer: "Keep text can only recompress JPEG photos. A PDF with no photos, or with images stored without loss, has nothing for it to shrink. The tool lists what it skipped, and Smallest file can still help." },
    ],
  },
  {
    slug: "reduce-pdf-size-under-1-mb",
    seoTitle: "How to Reduce a PDF to Under 1 MB",
    h1: "How to reduce a PDF's size to under 1 MB",
    seoDescription: "Get a PDF under 1 MB by working through the options in order: compress photos, remove pages, split the file. Honest about what is and is not possible.",
    answer: "To get a PDF under 1 MB, first compress it with Keep text, then try the Strong setting, then delete pages you do not need, and if it is still too large use Smallest file or split the document. No tool can promise an exact size, because it depends on what the PDF contains, but this order gets most files there with the least loss.",
    published: "2026-10-31",
    updated: "2026-12-12",
    tools: ["compress-pdf", "delete-pdf-pages", "split-pdf", "pdf-to-images"],
    sections: [
      {
        heading: "Be realistic about the target",
        blocks: [
          { type: "p", text: "Email systems and upload forms often cap attachments at 1 MB, 2 MB or 5 MB. Whether a particular PDF can get under 1 MB depends on its content: a ten-page text document is already small, while fifty pages of high-resolution scans will need heavy compression, and may not fit at all without becoming hard to read." },
          { type: "p", text: "Toolwright's Compress PDF has a Target size goal with 200 KB, 500 KB, 1 MB and 2 MB presets (or any custom KB/MB limit). It searches image quality and resolution to land at or under your limit, and tells you plainly if the text, fonts or structure alone exceed the target." },
        ],
      },
      {
        heading: "The order to try things in",
        blocks: [
          { type: "ol", items: ["Open Compress PDF, keep the mode on Keep text, switch Goal to Target size and choose 1 MB (or enter 750 KB for email). Text, links and forms stay as they are.", "If Keep text cannot reach the limit, remove pages you do not need, such as blank pages, cover sheets or duplicates, with Delete PDF Pages.", "Try Smallest file with Target size. This turns every page into a picture, which usually saves the most, but the text can no longer be selected, searched or copied.", "If it still does not fit, split the document into parts and send them separately."] },
          { type: "tool", slug: "compress-pdf", text: "Start with Compress PDF. Your file stays on your device." },
        ],
      },
      {
        heading: "What each step costs you",
        blocks: [
          { type: "table", caption: "Ways to make a PDF smaller", head: ["Step", "What you give up"], rows: [["Keep text, Balanced", "A little photo detail"], ["Keep text, Strong", "More photo detail"], ["Delete pages", "The pages you delete"], ["Smallest file", "Selectable text, links, forms, bookmarks"], ["Split into parts", "One file becomes several"]] },
          { type: "p", text: "Scanned documents are the hard case. A scan is a picture of each page, so there is no text to keep, and Keep text has little to work with. For scans, Smallest file is the usual route, and a lower setting is worth trying before the Strong one." },
        ],
      },
      {
        heading: "Aim a little below the limit",
        blocks: [
          { type: "p", text: "Email attaches files as text, which makes them about a third bigger than they are on your disk. A 1 MB limit on an email can therefore mean a file of roughly 700 to 750 KB. If a form or a mail system rejects a file that Toolwright shows as just under the limit, compress it once more at a stronger setting." },
          { type: "p", text: "After each run the tool shows the new size next to the original, so you can see whether another pass is worth it before you download anything." },
        ],
      },
      {
        heading: "If the file is just too big",
        blocks: [
          { type: "p", text: "Split the PDF into two or three parts and compress each one. Or, if a recipient only needs to look at some pages, extract those pages into a new file. Both keep every page sharp and each part may fit on its own." },
          { type: "tool", slug: "split-pdf", text: "Split the PDF into parts that each fit." },
        ],
      },
    ],
    faq: [
      { question: "Can I compress a PDF to exactly 100 KB or 1 MB?", answer: "Compress PDF's Target size goal searches for the highest image quality that lands at or under your limit, rather than an exact byte size. If the text, fonts or structure alone are larger than the target, it tells you honestly and gives the smallest result found." },
      { question: "Why is my PDF so big?", answer: "Almost always because of pictures: phone photos, scanned pages or images pasted from other programs. Text and drawings take very little space." },
      { question: "Does compressing remove text from the PDF?", answer: "Keep text does not. Smallest file does, in the sense that each page becomes a picture, so the text can no longer be selected or searched." },
    ],
  },
  {
    slug: "merge-pdf-without-uploading",
    seoTitle: "How to Merge PDF Files Without Uploading",
    h1: "How to merge PDF files without uploading them",
    seoDescription: "Combine PDFs into one file on your own device. Step by step, with tips on ordering pages, mixing in pictures and keeping the result small.",
    answer: "To merge PDFs without uploading them, open a browser-based merge tool on your computer or phone, add your files, put them in order and download the combined document. In Toolwright's Merge PDF the files are combined on your device, so nothing is uploaded, and there is no sign-up and no watermark.",
    published: "2026-10-31",
    updated: "2026-12-19",
    tools: ["merge-pdf", "images-to-pdf", "extract-pdf-pages", "pdf-organizer", "compress-pdf", "pdf-page-numbers"],
    sections: [
      {
        heading: "Merge PDFs in three steps",
        blocks: [
          { type: "ol", items: ["Open Merge PDF and add two or more PDF files, by dropping them in or choosing them from your disk.", "Use the arrows to put the files in the order you want them to appear.", "Click Merge and download the combined PDF."] },
          { type: "tool", slug: "merge-pdf", text: "Merge your PDFs now. They never leave your device." },
        ],
      },
      {
        heading: "Merge PDFs on an Android phone or an iPhone",
        blocks: [
          { type: "p", text: "The same page works in a phone's browser, with nothing to install. The steps differ a little, because a phone has no window to drag files from." },
          { type: "ol", items: ["Open Merge PDF in your phone's browser and tap the box at the top. The phone's own file picker opens.", "Choose your PDFs. If the picker takes only one at a time, tap Add more PDFs and choose the next one: each file joins the list under the others.", "Put the files in order with the up and down arrows next to each name. The arrows are easier than dragging on a small screen.", "Tap Merge and then the download button. Your browser saves the file where it saves other downloads."] },
          { type: "p", text: "The files must be on the phone or in a place its file picker can reach. If a PDF is in an email or a chat, save it to the phone first. Keep the page open until the download is done, and merge very large scans on a computer, because a phone has less memory to work with." },
        ],
      },
      {
        heading: "Why do it in the browser",
        blocks: [
          { type: "p", text: "Documents you merge are often the ones you would rather not hand to a stranger: an application with ID scans, a set of invoices, a contract and its appendices. When the work happens in your browser, the files are read from your disk into the page and the result is saved back, so no copy is made elsewhere. You can verify it by watching the Network tab of your developer tools while you merge." },
        ],
      },
      {
        heading: "Mixing in pictures and scans",
        blocks: [
          { type: "p", text: "Merge PDF takes PDF files. If part of your document is a set of photos or scans saved as JPG, PNG or WebP, first turn them into a PDF with Images to PDF, which lets you choose the page size and margins, and then merge that PDF with the others." },
          { type: "tool", slug: "images-to-pdf", text: "Turn pictures into a PDF before you merge." },
        ],
      },
      {
        heading: "Merge, combine, join, append: the same job",
        blocks: [
          { type: "p", text: "People search for this under several names, but the result is the same: several PDF files become one file, with the pages of the first followed by the pages of the second, and so on. If you want only some pages from a file, extract them first and merge the new file; if you want to cut a PDF apart instead, that is splitting." },
          { type: "tool", slug: "extract-pdf-pages", text: "Pull just the pages you need out of a PDF before you merge." },
        ],
      },
      {
        heading: "Check the order before you send it",
        blocks: [
          { type: "p", text: "The most common mistake is a wrong order, such as a cover letter that ended up last. The merge tool lists the files with arrows so you can reorder them before you merge, and the PDF Page Organizer shows a preview of every page afterwards, so you can move a single page that is out of place." },
          { type: "p", text: "Scanned pages are pictures, so a merged file of scans can be large even when each part is small. If the result is too big for an email, compress it as the last step." },
        ],
      },
      {
        heading: "Before and after you merge",
        blocks: [
          { type: "ul", items: ["To reorder single pages after merging, or remove some, use the PDF Page Organizer, which shows each page.", "If the merged file is too large to email, compress it afterwards.", "If the merged document needs page numbers, add them after merging so they run through the whole file."] },
          { type: "tool", slug: "compress-pdf", text: "Compress the merged file to make it easier to send." },
        ],
      },
    ],
    faq: [
      { question: "Is there a limit on how many PDFs I can merge?", answer: "Toolwright sets no limit on the number of files or pages. The practical limit is your device's memory, and merging a few hundred megabytes is usually fine on a modern computer." },
      { question: "Does merging PDFs add a watermark?", answer: "No. The merged file contains your pages and nothing else." },
      { question: "Can I merge PDFs on my phone?", answer: "Yes, in a modern mobile browser. Very large files may be slower or run out of memory on a phone." },
    ],
  },
  {
    slug: "what-is-exif-data",
    seoTitle: "What Is EXIF Data and How to Remove It",
    h1: "What EXIF data is, and how to remove it from your photos",
    seoDescription: "EXIF data is the hidden information in a photo: camera, date and often GPS location. See what yours reveals and remove it before you share.",
    answer: "EXIF data is information a camera or phone writes into a photo file: the camera and lens, exposure settings, the date and time, and often the GPS location where you took it. You can see it with an EXIF viewer and remove it with an EXIF remover before you share a photo.",
    published: "2026-10-31",
    updated: "2026-10-31",
    tools: ["exif-viewer", "exif-remover", "image-compressor"],
    sections: [
      {
        heading: "What is stored in a photo",
        blocks: [
          { type: "p", text: "Almost every photo from a phone or a digital camera carries a block of metadata called EXIF. It typically includes:" },
          { type: "ul", items: ["The camera or phone model and the lens.", "Exposure settings: shutter speed, aperture, ISO, focal length.", "The date and time the picture was taken.", "The GPS coordinates, if location tagging was on.", "The software that edited the file, and sometimes a comment or a copyright line."] },
          { type: "p", text: "Other metadata formats such as XMP can carry more, for example editing history and keywords." },
        ],
      },
      {
        heading: "Why it matters for privacy",
        blocks: [
          { type: "p", text: "The GPS coordinates are the part that matters most. A photo taken at home and posted somewhere that keeps its metadata can reveal where you live. The timestamp and the device model can also say more about you than you meant to share." },
          { type: "p", text: "Many apps and websites remove metadata when you upload a picture, but not all do, and you cannot tell which from the outside. Photos you send as files, attach to emails or post on small sites are the ones most likely to arrive intact." },
        ],
      },
      {
        heading: "See what a photo reveals",
        blocks: [
          { type: "p", text: "Drop a photo into the EXIF Viewer to read the camera, settings, date and GPS fields. The file is read in your browser and never uploaded." },
          { type: "tool", slug: "exif-viewer", text: "Check what a photo reveals before you share it." },
        ],
      },
      {
        heading: "Remove it",
        blocks: [
          { type: "p", text: "The EXIF & Metadata Remover strips EXIF, GPS, XMP and comment data from JPEG, PNG and WebP files. It copies the picture's pixels byte for byte, so the image quality does not change and the file is not recompressed. By default it keeps the embedded color profile so colors look identical; you can turn that off to remove it too." },
          { type: "tool", slug: "exif-remover", text: "Remove the metadata from your photos." },
          { type: "p", text: "Re-saving a picture by drawing it on a canvas, which is what the Image Compressor does, also leaves the metadata behind, but it recompresses the picture. If you only want to remove metadata, use the remover so the pixels stay exactly as they are." },
        ],
      },
      {
        heading: "What removing EXIF data does not hide",
        blocks: [
          { type: "p", text: "Removing metadata only removes what is stored in the file. It cannot hide what the picture shows: a street sign, a house number, a car registration, a recognizable view from your window or a face. Look at the picture itself before you share it, as well as at its metadata." },
          { type: "p", text: "It also does not change the file name, which can carry a date or a place if you named it that way, and it does not affect copies of the photo that already exist elsewhere, such as the original on your phone or a version you posted earlier." },
          { type: "ol", items: ["Open the photo in the EXIF Viewer to see what it carries.", "Remove the metadata, and keep the cleaned copy for sharing.", "Check the picture itself for anything you would rather not show, and rename the file if its name gives something away."] },
        ],
      },
    ],
    faq: [
      { question: "Does a screenshot have EXIF data?", answer: "Screenshots usually carry far less than photos, with no camera settings and no GPS location, though they can contain a date and the software that made them." },
      { question: "Does removing EXIF data reduce image quality?", answer: "Not with a lossless remover. The EXIF & Metadata Remover copies the picture data unchanged and only drops the metadata, so quality is the same." },
      { question: "Can I stop my phone adding GPS to photos?", answer: "Yes. Turn off location tagging for the camera in your phone's settings. Photos taken afterwards will not carry coordinates, but photos already taken keep theirs until you remove them." },
    ],
  },
  {
    slug: "jpg-vs-png-vs-webp",
    seoTitle: "JPG vs PNG vs WebP: Which to Use",
    h1: "JPG vs PNG vs WebP: which image format should you use?",
    seoDescription: "Compare JPG, PNG and WebP for photos, logos, screenshots and web pages. A plain table, when each wins and how to convert between them privately.",
    answer: "Use JPG for photos when file size matters and you do not need transparency, PNG for screenshots, logos and graphics that need sharp edges or transparency, and WebP when you want smaller files than either for the web and your audience uses current browsers. JPG and WebP are lossy; PNG is lossless.",
    published: "2026-10-31",
    updated: "2026-10-31",
    tools: ["image-converter", "image-compressor", "image-resizer"],
    sections: [
      {
        heading: "The short comparison",
        blocks: [
          { type: "table", caption: "JPG, PNG and WebP compared", head: ["", "JPG", "PNG", "WebP"], rows: [["Compression", "Lossy", "Lossless", "Lossy or lossless"], ["Transparency", "No", "Yes", "Yes"], ["Best for", "Photos", "Screenshots, logos, line art, text", "Photos and graphics on the web"], ["File size for a photo", "Small", "Large", "Usually the smallest"], ["Support", "Everywhere", "Everywhere", "Current browsers and most apps"]] },
          { type: "p", text: "Lossy means some detail is thrown away to save space, and every re-save at a lower quality throws away a little more. Lossless means the picture can be restored exactly." },
        ],
      },
      {
        heading: "Which one for which job",
        blocks: [
          { type: "ul", items: ["A photograph to email or upload: JPG, or WebP if the place accepts it.", "A screenshot with text: PNG, because lossy compression smears small text.", "A logo or icon with a transparent background: PNG or WebP.", "A picture on a web page where speed matters: WebP, with JPG as the safe fallback.", "A file you will edit again: keep a PNG or the original, and export JPG or WebP copies, because each lossy save costs detail."] },
        ],
      },
      {
        heading: "Converting between them",
        blocks: [
          { type: "p", text: "Changing a PNG to JPG fills transparent areas with a background color, because JPG has no transparency. Changing a JPG to PNG makes the file larger without making the picture better, since the detail the JPG already lost does not come back." },
          { type: "tool", slug: "image-converter", text: "Convert images between JPG, PNG, WebP and AVIF in your browser." },
          { type: "p", text: "AVIF is a newer format that can be smaller still. Whether your browser can create it depends on the browser, so the converter lists it as depending on your browser." },
        ],
      },
      {
        heading: "Common mistakes",
        blocks: [
          { type: "ul", items: ["Saving a JPG as PNG to improve it. The detail the JPG already lost does not come back, so the file only gets bigger.", "Saving the same JPG again and again at a lower quality. Each save costs a little more detail, so keep an original and export copies from it.", "Using JPG for a screenshot with small text. The compression smears the edges of letters; PNG keeps them sharp.", "Sending a 12-megapixel phone photo where a page shows 1,600 pixels across. Resizing first often saves more than any quality setting."] },
          { type: "p", text: "A photo that is several megabytes as a PNG is often several times smaller as a JPG or WebP, which is why photos on the web are rarely PNG." },
        ],
      },
      {
        heading: "Making files smaller",
        blocks: [
          { type: "p", text: "A PNG is lossless, so lowering a quality setting does not shrink it; resizing the picture or switching to WebP or JPG does. For JPG and WebP, a quality around 75 to 85 percent is a common starting point that keeps files much smaller with little visible loss, but look at the result." },
          { type: "tool", slug: "image-compressor", text: "Compress JPG, PNG and WebP images and compare the sizes before and after." },
          { type: "tool", slug: "image-resizer", text: "Resize large photos to the dimensions you actually need." },
        ],
      },
    ],
    faq: [
      { question: "Is WebP better than JPG?", answer: "For most photos WebP gives a smaller file at similar quality, and it supports transparency. JPG is still the safest choice when a place may not accept WebP." },
      { question: "Does converting PNG to JPG lose quality?", answer: "Yes. JPG is lossy, so some detail is discarded, and transparent areas are filled with a color." },
      { question: "Why is my PNG so large?", answer: "PNG stores every pixel without loss, which suits graphics but makes photos large. Resize the picture or save it as WebP or JPG to shrink it." },
    ],
  },
  {
    slug: "does-this-tool-upload-my-files",
    seoTitle: "How to Tell If an Online Tool Uploads Files",
    h1: "How to tell whether an online tool uploads your files",
    seoDescription: "A 60-second check anyone can do with the browser's Network tab, plus what it proves and what it cannot. Works for any website, not just ours.",
    answer: "To tell whether a website uploads your file, open your browser's developer tools, switch to the Network tab, clear it, use the tool, and look for requests that send data out. If a tool really runs in your browser, no request carries your file, and it keeps working offline after you have used it once.",
    published: "2026-10-31",
    updated: "2026-10-31",
    tools: ["compress-pdf", "exif-remover"],
    sections: [
      {
        heading: "The 60-second Network tab check",
        blocks: [
          { type: "ol", items: ["Open the tool's page and wait for it to load.", "Press F12 (or Ctrl or Cmd plus Shift plus I) to open the developer tools and choose the Network tab.", "Click the clear button so the list is empty.", "Use the tool with a file or some text.", "Look at the list. Requests to the site's own address that fetch scripts or fonts are normal. A request with a method of POST or PUT, or one whose size is about the size of your file, is the sign of an upload."] },
          { type: "p", text: "If the list stays empty or shows nothing that carries your data, the work was done on your device." },
        ],
      },
      {
        heading: "The offline test",
        blocks: [
          { type: "p", text: "Use the tool once with a test file. Then turn on airplane mode, or choose Offline in the Network tab, and use it again. A tool that depends on a server stops working. One that runs in your browser carries on, because everything it needs is already on your device." },
        ],
      },
      {
        heading: "Signs a tool uploads your file",
        blocks: [
          { type: "ul", items: ["The page says it will delete your files after an hour or a day. If it can delete them, it received them.", "A progress bar labelled uploading, or one that moves at the speed of your internet connection rather than your computer.", "It stops working when you go offline after the page has loaded.", "It asks you to sign up before it processes a file, or limits the size of file you may use to something a server would have to handle."] },
          { type: "p", text: "None of these is proof on its own, and a tool that shows none of them is not automatically private, which is why the Network tab check above is worth doing." },
        ],
      },
      {
        heading: "What these checks prove, and what they do not",
        blocks: [
          { type: "ul", items: ["They show what this page did on this visit. They cannot show what a different version of the page, or another visitor's session, might do.", "They cannot see inside browser extensions, which may read what you type on any page.", "A Content Security Policy that only allows connections to the site's own address makes the browser itself refuse requests to anywhere else. You can see a site's policy in the response headers of its page in the Network tab.", "An open-source project lets you read the code and check that nothing is sent, which is the strongest check of all."] },
        ],
      },
      {
        heading: "How Toolwright does it",
        blocks: [
          { type: "p", text: "Toolwright's tools run in your browser, the page's policy allows connections only to its own site, and it has no analytics or third-party scripts. Each tool page shows a live count of requests made to other sites, which should read zero. You can try the check on a file tool such as Compress PDF or the EXIF Remover." },
          { type: "tool", slug: "compress-pdf", text: "Try the Network tab check on Compress PDF." },
        ],
      },
    ],
    faq: [
      { question: "Is a tool that says it is private really private?", answer: "Not necessarily. A claim is only as good as what you can check. The Network tab test and the offline test are quick ways to check it yourself." },
      { question: "Can a website read my files without me choosing them?", answer: "No. A web page can only read files you pick or drop onto it. It cannot browse your disk." },
      { question: "Does HTTPS mean my file is not uploaded?", answer: "No. HTTPS encrypts what is sent so others cannot read it on the way. It says nothing about whether the site receives it." },
    ],
  },
  {
    slug: "which-online-tools-upload-your-files",
    seoTitle: "Which Online PDF and Image Tools Upload Files?",
    h1: "Which online PDF and image tools upload your files? We measured 15",
    seoDescription: "We measured 25 jobs on 15 well-known PDF and image sites to see which send your file to a server. The results, the method, and how to check any tool.",
    answer: "Tested on 14 December 2026: in 20 of 25 jobs on 15 well-known PDF and image sites, the test file left the browser and went to a server. All nine PDF compressors from other services sent the file. Five jobs ran in the browser without sending the file: PDF24's image compressor, PDFgear's PDF merger, CompressJPEG, Optimizilla and Squoosh. Toolwright did not send the file in any of its three jobs.",
    published: "2026-12-14",
    updated: "2026-12-14",
    tools: ["compress-pdf", "merge-pdf", "image-compressor"],
    sections: [
      {
        heading: "The results",
        blocks: [
          { type: "p", text: "Each row is one job on one site: compress a PDF, merge two PDFs, or compress a JPG. Sites that do not offer a job have no row for it. \"Sent\" means one server received at least as many bytes as the test file after the file was chosen, and a request to that server carried it. The list is not a ranking; it is a set of well-known services for these jobs." },
          {
            type: "table",
            caption: "Upload test results, measured 14 December 2026",
            head: ["Service", "Job", "File sent to a server", "Where it went", "Sign-in or payment asked", "Tested"],
            rows: [
              ["Adobe Acrobat online", "Compress PDF", "Yes", "unity-ew1.adobe.io", "No (the test stopped before the result)", "14 Dec 2026"],
              ["Adobe Acrobat online", "Merge PDF", "Yes", "acp-aep-cs-blobstore-prod-jpn3-data.adobe.io", "No (the test stopped before the result)", "14 Dec 2026"],
              ["Compressor.io", "Compress JPG", "Yes", "compressor.io", "No", "14 Dec 2026"],
              ["CompressJPEG", "Compress JPG", "No", "Not sent", "No", "14 Dec 2026"],
              ["FreeConvert", "Compress PDF", "Yes", "s110-spsl.freeconvert.com", "No", "14 Dec 2026"],
              ["FreeConvert", "Compress JPG", "Yes", "s163-isny.freeconvert.com", "No", "14 Dec 2026"],
              ["iLoveIMG", "Compress JPG", "Yes", "api1.iloveimg.com", "No", "14 Dec 2026"],
              ["iLovePDF", "Compress PDF", "Yes", "api93.ilovepdf.com", "No", "14 Dec 2026"],
              ["iLovePDF", "Merge PDF", "Yes", "api105.ilovepdf.com", "No", "14 Dec 2026"],
              ["Optimizilla (imagecompressor.com)", "Compress JPG", "No", "Not sent", "No", "14 Dec 2026"],
              ["PDF24 Tools", "Compress PDF", "Yes", "filetools19.pdf24.org", "No", "14 Dec 2026"],
              ["PDF24 Tools", "Merge PDF", "Yes", "filetools49.pdf24.org", "No", "14 Dec 2026"],
              ["PDF24 Tools", "Compress JPG", "No", "Not sent", "No", "14 Dec 2026"],
              ["PDF2Go", "Compress PDF", "Yes", "www18.pdf2go.com", "No", "14 Dec 2026"],
              ["PDF2Go", "Merge PDF", "Yes", "www2.pdf2go.com and www27.pdf2go.com, one file each", "No (the test stopped before the result)", "14 Dec 2026"],
              ["PDFgear online", "Compress PDF", "Yes", "convfiles2.pdfgear.com", "No", "14 Dec 2026"],
              ["PDFgear online", "Merge PDF", "No", "Not sent", "No", "14 Dec 2026"],
              ["Sejda", "Compress PDF", "Yes", "www.sejda.com", "No", "14 Dec 2026"],
              ["Sejda", "Merge PDF", "Yes", "www.sejda.com", "A free limit of 3 tasks per hour was shown after the upload; it was our fourth Sejda task that hour", "14 Dec 2026"],
              ["Smallpdf", "Compress PDF", "Yes", "A storage bucket named smallpdf-production-files on r2.cloudflarestorage.com", "No (the test stopped before the result)", "14 Dec 2026"],
              ["Smallpdf", "Merge PDF", "Yes", "The same storage bucket on r2.cloudflarestorage.com", "No", "14 Dec 2026"],
              ["Soda PDF online", "Compress PDF", "Yes", "api-gw.sodapdf.com", "A page to choose a paid plan was shown before the result", "14 Dec 2026"],
              ["Soda PDF online", "Merge PDF", "Yes", "api-gw.sodapdf.com", "A page to choose a paid plan was shown before the result", "14 Dec 2026"],
              ["Squoosh", "Compress JPG", "No", "Not sent", "No", "14 Dec 2026"],
              ["TinyPNG", "Compress JPG", "Yes", "tinypng.com", "No", "14 Dec 2026"],
              ["Toolwright", "Compress PDF", "No", "Not sent", "No", "14 Dec 2026"],
              ["Toolwright", "Merge PDF", "No", "Not sent", "No", "14 Dec 2026"],
              ["Toolwright", "Compress JPG", "No", "Not sent", "No", "14 Dec 2026"],
            ],
          },
          { type: "p", text: "Sending a file to a server is not proof of misuse. Several of these services say on their pages that they delete files after a set time. What this test shows is narrower: on that day, the file left the visitor's device." },
          { type: "p", text: "The same site can behave differently from one tool to the next. PDF24 compressed the JPG in the browser but sent both PDF jobs to its servers. PDFgear merged the PDFs in the browser but sent the PDF it compressed. So check the tool you are about to use, not the site in general." },
          { type: "p", text: "On some pages other hosts, such as error-reporting and analytics services, also received many bytes after the file was chosen. What those bytes contained cannot be seen from outside, so the table names only the host whose request carried the file. The evidence files list every host." },
        ],
      },
      {
        heading: "How we measured it",
        blocks: [
          { type: "ol", items: ["We made three test files that hold no personal data: two 2-page PDFs of about 700 KB each and a JPG of about 600 KB.", "Each job ran in a new Chromium profile with no cookies, no extensions and no account. Where a cookie banner had a button to decline, we declined.", "Every connection went through a small proxy on the test machine that counts the bytes the browser sends to each host. It does not decrypt anything, so it catches an upload however the page sends it.", "We chose the file, pressed the page's main button when it had one, and waited until the byte counts stopped moving.", "A job counts as sent when one host received at least the size of the test file and a request to that host carried it, such as a POST to an upload address or a PUT to a storage address. A job counts as not sent only if the page finished the job (it showed the result or a download button) and no host received that many bytes."] },
          { type: "p", text: "Limits of the test: it shows what each page did on one day, from one network location, in Chromium. Pages change, and some show different versions to different visitors. Adobe's pages showed an Access Denied page to the automated browser in its hidden (headless) mode, so its two jobs ran in a visible browser window. We did not download or open the results, so the table does not say whether a watermark was added." },
          { type: "link", href: `${SITE.repo}/tree/main/docs/research/upload-test`, label: "See the evidence for every row", text: "For each row, the bytes sent to every host, the requests, the visible text at the end and the test files are saved in the project's public repository, with the script that ran the test." },
        ],
      },
      {
        heading: "Repeat the test yourself in two minutes",
        blocks: [
          { type: "ol", items: ["Open a private window so no earlier sign-in or cookie is involved, and go to the tool's page.", "Press F12 (or Ctrl or Cmd plus Shift plus I), choose the Network tab, tick Preserve log, and clear the list.", "Choose a file that holds nothing private, a little larger than 500 KB so it stands out, and run the job.", "Look for a request with the method POST or PUT. Click it and look at its Payload tab and request headers: a payload that names your file, or a content-length close to your file's size, means the file was sent.", "Note the address the request went to. That is where the file went."] },
          { type: "p", text: "The Size column in the Network tab shows what came back, not what was sent, so an upload can look small there. The request's own payload and headers are what to read." },
        ],
      },
      {
        heading: "How to check any tool yourself",
        blocks: [
          { type: "link", href: "/guides/does-this-tool-upload-my-files", label: "How to tell whether an online tool uploads your files", text: "The quickest checks, including the offline test and what each check proves and does not prove, are in our guide" },
          { type: "p", text: "Toolwright's tools run in the browser, and the site's content security policy lets pages connect only to toolwright.com, so the browser itself blocks a request to anywhere else. Each tool page shows a live count of requests made to other sites. You can run the steps above on any of them." },
          { type: "tool", slug: "compress-pdf", text: "Run the test on a PDF compressor that keeps the file on your device." },
          { type: "tool", slug: "merge-pdf", text: "Merge PDFs in the browser and watch the Network tab stay quiet." },
          { type: "tool", slug: "image-compressor", text: "Compress a JPG, PNG or WebP image without sending it anywhere." },
        ],
      },
    ],
    faq: [
      { question: "Does an upload mean a service misuses my file?", answer: "No. An upload means the file reached the service's server. Many services say they delete files after a set time. This test cannot see what a server does with a file after it arrives." },
      { question: "Why did one site upload in one job and not in another?", answer: "Sites build each tool separately. Some jobs are done in the browser and others on a server, even on the same site, so check the tool you are about to use." },
      { question: "How often is this test repeated?", answer: "The plan is to run it again every six months. The date at the top of the page is the date of the last run." },
    ],
  },
  {
    slug: "cidr-notation-and-subnet-masks",
    seoTitle: "CIDR Notation and Subnet Masks Explained",
    h1: "CIDR notation and subnet masks explained, with a table",
    seoDescription: "What /24 means, how many hosts a subnet holds and how masks map to prefixes. A reference table for IPv4, plus a calculator that does the sums.",
    answer: "CIDR notation writes a network as an address and a prefix length, such as 192.168.1.0/24, where the number after the slash is how many leading bits identify the network. A /24 has 256 addresses, of which 254 can be given to hosts, and its subnet mask is 255.255.255.0.",
    published: "2026-10-31",
    updated: "2026-10-31",
    tools: ["subnet-calculator", "port-numbers"],
    sections: [
      {
        heading: "What the number after the slash means",
        blocks: [
          { type: "p", text: "An IPv4 address has 32 bits. The prefix length says how many of them, counted from the left, name the network. The rest name the host inside it. In 192.168.1.0/24 the first 24 bits (192.168.1) name the network and the last 8 bits can be any of 256 values." },
          { type: "p", text: "The subnet mask is the same idea written as an address: 24 one-bits followed by 8 zero-bits is 255.255.255.0. The wildcard mask, used in some router configurations, is the mask turned inside out: 0.0.0.255." },
        ],
      },
      {
        heading: "Reference table for common prefixes",
        blocks: [
          { type: "table", caption: "IPv4 prefix lengths", head: ["Prefix", "Subnet mask", "Addresses", "Usable hosts"], rows: [["/8", "255.0.0.0", "16,777,216", "16,777,214"], ["/16", "255.255.0.0", "65,536", "65,534"], ["/24", "255.255.255.0", "256", "254"], ["/25", "255.255.255.128", "128", "126"], ["/26", "255.255.255.192", "64", "62"], ["/27", "255.255.255.224", "32", "30"], ["/28", "255.255.255.240", "16", "14"], ["/29", "255.255.255.248", "8", "6"], ["/30", "255.255.255.252", "4", "2"], ["/31", "255.255.255.254", "2", "2 (point-to-point links)"], ["/32", "255.255.255.255", "1", "1 (a single host)"]] },
          { type: "p", text: "Usable hosts are two fewer than the addresses because the first address names the network and the last is the broadcast address. A /31 is the exception, defined for links between two routers (RFC 3021), and a /32 is one address." },
        ],
      },
      {
        heading: "Two worked examples",
        blocks: [
          { type: "p", text: "Which network is 192.168.10.77/26 in? A /26 has 64 addresses, so networks start at multiples of 64 in the last number: 0, 64, 128 and 192. The address 77 sits between 64 and 127, so the network is 192.168.10.64/26. Its broadcast address is 192.168.10.127, and the usable hosts run from 192.168.10.65 to 192.168.10.126." },
          { type: "p", text: "How do you split 192.168.10.0/24 into four equal subnets? Four subnets need two more bits, so the prefix grows from /24 to /26, and each subnet holds 64 addresses." },
          { type: "ul", items: ["192.168.10.0/26 covers .0 to .63", "192.168.10.64/26 covers .64 to .127", "192.168.10.128/26 covers .128 to .191", "192.168.10.192/26 covers .192 to .255"] },
        ],
      },
      {
        heading: "IPv6 uses the same idea",
        blocks: [
          { type: "p", text: "An IPv6 address has 128 bits, and the prefix length counts leading bits in the same way. A /64 is the usual size for a single local network, and 2001:db8::/32 is a block set aside for documentation and examples (RFC 3849). IPv6 has no broadcast address and no dotted subnet mask, so only the prefix length is used." },
        ],
      },
      {
        heading: "Private ranges",
        blocks: [
          { type: "ul", items: ["10.0.0.0/8 (10.0.0.0 to 10.255.255.255)", "172.16.0.0/12 (172.16.0.0 to 172.31.255.255)", "192.168.0.0/16 (192.168.0.0 to 192.168.255.255)"] },
          { type: "p", text: "These three blocks are reserved for private networks (RFC 1918) and are not routed on the public internet." },
        ],
      },
      {
        heading: "Let a calculator do the sums",
        blocks: [
          { type: "p", text: "For anything beyond a table, such as splitting a /24 into four /26 subnets, turning an address range into the fewest CIDR blocks or merging a list of networks, the IP & Subnet Calculator does the arithmetic for IPv4 and IPv6, in your browser, with nothing sent anywhere." },
          { type: "tool", slug: "subnet-calculator", text: "Work out a network's mask, range and host count." },
          { type: "p", text: "Writing firewall rules as well? The list of common port numbers is one search away." },
          { type: "tool", slug: "port-numbers", text: "Look up which service uses which port." },
        ],
      },
    ],
    faq: [
      { question: "How many hosts are in a /24?", answer: "A /24 has 256 addresses and 254 usable host addresses, because the first is the network address and the last is the broadcast address." },
      { question: "What is the difference between a subnet mask and a prefix length?", answer: "They say the same thing. 255.255.255.0 and /24 both mean that the first 24 bits identify the network." },
      { question: "Does IPv6 use subnet masks?", answer: "IPv6 uses the same prefix-length notation, such as 2001:db8::/32, and has no broadcast address or dotted mask." },
    ],
  },
  {
    slug: "how-to-read-a-jwt-safely",
    seoTitle: "How to Read a JWT Safely Without Uploading",
    h1: "How to read a JWT safely",
    seoDescription: "Inspect a JWT header, payload and claims without leaking secrets. Learn why decoding is not verification and how to check tokens locally.",
    answer: "A JSON Web Token (JWT) is three Base64URL-encoded segments separated by dots: header, payload and signature. Anyone can decode the header and payload without a secret key, which is why you should never put passwords in a JWT and never paste a live production token into a website that uploads it to a server.",
    published: "2026-12-11",
    updated: "2026-12-11",
    tools: ["jwt-decoder", "jwt-generator", "base64-encoder"],
    sections: [
      {
        heading: "The three parts of a JWT",
        blocks: [
          { type: "p", text: "A signed JWT uses JSON Web Signature (JWS, RFC 7515) to carry JSON Web Token claims (JWT, RFC 7519) as three strings joined by periods: header.payload.signature. Neither the header nor the payload is encrypted; both are JSON objects encoded with Base64URL without trailing = padding." },
          { type: "p", text: "Consider this example token created with Toolwright's JWT Generator using HS256 and the throwaway secret example-secret-do-not-use: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzQyIiwicm9sZSI6ImVkaXRvciIsImlhdCI6MTc5Njk0NzIwMCwiZXhwIjoxNzk2OTUwODAwfQ.Ka05kgRUG_8DhtsRf8nRWJk7bjefZjMVFQNXg2G2JCE." },
          { type: "table", caption: "What each segment of the example JWT decodes to", head: ["Part", "Encoded value (shortened)", "Decoded meaning"], rows: [["Header", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9", '{"alg":"HS256","typ":"JWT"} — signing algorithm and token type'], ["Payload", "eyJzdWIiOiJ1c2VyXzQyIiwicm9sZSI6ImVkaXRvciIs...", '{"sub":"user_42","role":"editor","iat":1796947200,"exp":1796950800}'], ["Signature", "Ka05kgRUG_8DhtsRf8nRWJk7bjefZjMVFQNXg2G2JCE", "HMAC-SHA256 over header.payload using the shared secret"]] },
          { type: "p", text: "Because the first two parts are plain Base64URL, you can also decode either part on its own with a Base64 decoder and see the exact JSON text." },
          { type: "tool", slug: "base64-encoder", text: "Decode individual Base64URL segments directly in your browser." },
        ],
      },
      {
        heading: "Why decoding is not verifying",
        blocks: [
          { type: "p", text: "Decoding a JWT only reverses Base64URL so you can read the JSON. It does not prove who created the token or whether anyone modified the payload after it was issued. Anyone can change role from editor to admin, re-encode the payload and leave the signature untouched." },
          { type: "p", text: "Verification checks the signature against the issuer's secret (for HS256, HS384 or HS512) or public key (for RS256, ES256 and other asymmetric algorithms). In Toolwright's JWT Decoder, pasting the example token above with example-secret-do-not-use reports a valid signature, while wrong-secret reports invalid. Asymmetric algorithms such as RS256 and ES256 can be decoded in the tool, and their headers and claims inspected, though signature verification in the tool currently covers HS256, HS384 and HS512 only." },
          { type: "tool", slug: "jwt-decoder", text: "Inspect a JWT's header, payload, expiry times and HMAC signature locally." },
        ],
      },
      {
        heading: "Claims worth checking first",
        blocks: [
          { type: "p", text: "When debugging an authentication failure, start with the registered claims in RFC 7519 before looking at custom application fields. In the example token above, iat 1796947200 decodes to 2026-12-11T00:00:00.000Z and exp 1796950800 decodes to 2026-12-11T01:00:00.000Z." },
          { type: "table", caption: "Registered JWT claims to inspect when debugging", head: ["Claim", "Name", "What to check"], rows: [["exp", "Expiration time", "Unix timestamp in seconds; a token past exp must be rejected."], ["nbf", "Not before", "Unix timestamp before which the token is not yet valid; check for clock skew."], ["iat", "Issued at", "When the token was minted; useful for spotting stale cached tokens."], ["iss", "Issuer", "Must match the exact identity provider your server trusts."], ["aud", "Audience", "Must match your API or service; prevents tokens meant for another app being replayed."], ["sub", "Subject", "The user or service identifier the token represents."]] },
          { type: "p", text: "Always check alg in the header on your server as well: reject unexpected algorithms (especially none) rather than trusting whatever alg header the incoming token declares." },
        ],
      },
      {
        heading: "Why uploading a production token is a risk",
        blocks: [
          { type: "p", text: "A live bearer token is a temporary password. If you paste an active session or API token into a web debugger that sends requests to its backend, logs URLs or loads third-party analytics scripts, that token can end up in server logs, crash reports or browser history." },
          { type: "ul", items: ["Toolwright's JWT Decoder and JWT Generator run strictly in your browser using the Web Crypto API.", "Sharing via URL is disabled on both tools, so tokens and secrets are never written into the address bar or browser history.", "You can verify this yourself: open your browser's Network tab before pasting a token, decode and verify it, and confirm zero outbound requests are sent.", "Even in a local tool, treat any real token or signing secret with care: prefer test tokens minted for development when reproducing bugs."] },
          { type: "tool", slug: "jwt-generator", text: "Mint HS256, HS384 or HS512 test tokens locally with Web Crypto." },
        ],
      },
    ],
    faq: [
      { question: "Can anyone read the contents of a JWT without the secret key?", answer: "Yes. Standard signed JWTs (JWS) only encode the header and payload with Base64URL. They are signed to detect tampering, not encrypted to hide data." },
      { question: "Does decoding a JWT verify that it is authentic?", answer: "No. Decoding only displays the JSON inside. Authenticity requires verifying the signature against the issuer's secret or public key and checking claims such as exp, iss and aud." },
      { question: "Are tokens pasted into Toolwright sent to a server or saved in the URL?", answer: "No. Both JWT Decoder and JWT Generator run in your browser with sharing disabled, so nothing is uploaded and nothing is written to the URL." },
    ],
  },
  {
    slug: "regex-cheat-sheet-for-javascript",
    seoTitle: "JavaScript Regex Cheat Sheet and Examples",
    h1: "Regex cheat sheet for JavaScript",
    seoDescription: "JavaScript regular expression reference table covering flags, named capture groups, lookbehind and ten tested patterns you can try live.",
    answer: "JavaScript regular expressions follow the ECMAScript RegExp engine built into your browser, supporting flags (g, i, m, s, u, y), named capture groups (?<name>...), lookahead and lookbehind assertions, and Unicode property escapes with the u flag. Toolwright's Regex Tester runs your browser's own JavaScript engine directly.",
    published: "2026-12-11",
    updated: "2026-12-11",
    tools: ["regex-tester"],
    sections: [
      {
        heading: "JavaScript regex syntax reference",
        blocks: [
          { type: "p", text: "Regular expression engines differ in subtle ways. Toolwright's Regex Tester uses your browser's JavaScript RegExp engine, not PCRE or Python. Features like possessive quantifiers (++) or atomic groups (?>...) are not part of JavaScript regex, while named capture groups, variable-length lookbehind and Unicode property escapes (\\p{...} with the u flag) are built in." },
          { type: "table", caption: "Core JavaScript regular expression tokens", head: ["Token", "Matches", "Example"], rows: [[".", "Any character except newline (or any character with the s flag)", "a.c matches abc"], ["\\d / \\D", "ASCII digit 0-9 / non-digit", "\\d{4} matches 2026"], ["\\w / \\W", "ASCII word char [A-Za-z0-9_] / non-word", "\\w+ matches user_42"], ["\\s / \\S", "Whitespace (space, tab, newline) / non-whitespace", "\\s+ collapses runs of spaces"], ["^ and $", "Start and end of string (or each line with the m flag)", "^## matches a heading start"], ["\\b / \\B", "Word boundary / non-boundary", "\\bcat\\b skips scatter"], ["[abc] / [^abc]", "Character class / negated class", "[0-9a-fA-F] matches hex"], ["*, +, ?, {n,m}", "0+, 1+, 0-1, or n to m repetitions (add ? for lazy)", "\\d{2,4} matches 2 to 4 digits"], ["(...) and (?:...)", "Capturing group and non-capturing group", "(?:https?) matches http or https"], ["(?<name>...)", "Named capture group (reference in replace with $<name>)", "(?<year>\\d{4}) captures year"], ["(?=...) / (?!...)", "Positive and negative lookahead", "\\b\\d+\\b(?!%) skips percentages"], ["(?<=...) / (?<!...)", "Positive and negative lookbehind", "(?<=\\$)\\d+ matches digits after $"]] },
        ],
      },
      {
        heading: "Flags in JavaScript RegExp",
        blocks: [
          { type: "p", text: "Flags sit after the closing slash (for example /pattern/gi) and change how the engine scans the text. Toolwright's Regex Tester exposes the six core JavaScript flags as toggles below the pattern field." },
          { type: "table", caption: "JavaScript regex flags supported in Regex Tester", head: ["Flag", "Name", "What it changes"], rows: [["g", "global", "Finds every match in the text instead of stopping at the first."], ["i", "ignore case", "Matches uppercase and lowercase letters without distinction."], ["m", "multiline", "Makes ^ and $ match the start and end of every line, not only the whole string."], ["s", "dotAll", "Allows . to match line breaks such as \\n."], ["u", "unicode", "Treats the pattern as Unicode code points and enables \\p{...} property escapes."], ["y", "sticky", "Matches only starting at the exact lastIndex position."]] },
          { type: "tool", slug: "regex-tester", text: "Open Regex Tester to try patterns, flags, named groups and replacements live." },
        ],
      },
      {
        heading: "Ten worked patterns tested in JavaScript",
        blocks: [
          { type: "p", text: "Every pattern below was run through Toolwright's JavaScript regex engine against the sample text shown. Paste any row into Regex Tester to inspect group positions or try a replacement." },
          { type: "table", caption: "Ten JavaScript regex patterns and their verified matches", head: ["Job", "Pattern and flags", "Sample input", "Verified output"], rows: [["ISO date (named groups)", "/(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})/g", "Released on 2026-12-11 and 2027-01-05.", "Matches: 2026-12-11, 2027-01-05 (year, month, day groups)"], ["Email addresses", "/[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+/gi", "Contact ada@example.com or grace.hopper@navy.mil.", "Matches: ada@example.com, grace.hopper@navy.mil"], ["Prices after $ (lookbehind)", "/(?<=\\$)\\d+(?:\\.\\d{2})?/g", "Items cost $12.50, €9.00 and $4.", "Matches: 12.50, 4 (skips €9.00)"], ["Numbers not followed by % (lookahead)", "/\\b\\d+\\b(?!%)/g", "50% off, 25 items, 100%, 8 left", "Matches: 25, 8 (skips 50% and 100%)"], ["Repeated words (backreference)", "/\\b(\\w+)\\s+\\1\\b/gi", "Check the the config before deploy.", "Matches: the the"], ["3- or 6-digit hex colours", "/#(?:[0-9a-fA-F]{3}){1,2}\\b/g", "Palette: #fff, #1a2b3c, #12.", "Matches: #fff, #1a2b3c (skips #12)"], ["Semantic version (named groups)", "/\\bv?(?<major>\\d+)\\.(?<minor>\\d+)\\.(?<patch>\\d+)\\b/g", "Upgrade v1.4.2 to 2.0.0.", "Matches: v1.4.2, 2.0.0"], ["Level-2 Markdown headings", "/^##\\s+(.+)$/gm", "# Title\\n## Setup\\nBody\\n## Usage", "Matches: ## Setup, ## Usage"], ["Unicode words (u flag)", "/\\p{L}+/gu", "café naïve 123 résumé", "Matches: café, naïve, résumé"], ["Swap Last, First (replace)", "/(\\w+),\\s*(\\w+)/g with replacement $2 $1", "Lovelace, Ada; Hopper, Grace", "Result: Ada Lovelace; Grace Hopper"]] },
        ],
      },
      {
        heading: "Engine differences and catastrophic backtracking",
        blocks: [
          { type: "p", text: "Because JavaScript uses a backtracking engine, nested quantifiers such as (a+)+ on a long non-matching string can stall the browser tab. Keep character classes specific, prefer negated classes such as [^\"]+ over greedy .* when matching delimited text, and avoid repeating a group that already contains a repetition." },
          { type: "p", text: "Also note that \\w in JavaScript only matches ASCII letters, digits and underscore. For accented or non-Latin letters, switch to the u flag and use \\p{L}+ as shown in pattern 9 above." },
        ],
      },
    ],
    faq: [
      { question: "Does JavaScript support lookbehind assertions?", answer: "Yes. Positive lookbehind (?<=...) and negative lookbehind (?<!...) are part of modern JavaScript and work in all current browsers, including variable-length patterns." },
      { question: "How do I reference a named capture group in a replacement string?", answer: "Use $<name> in JavaScript replacements (for example $<year>). Numbered groups use $1, $2 and so on, and $& inserts the entire match." },
      { question: "Why does \\w not match accented letters like é in JavaScript?", answer: "JavaScript defines \\w strictly as ASCII [A-Za-z0-9_]. Turn on the u (unicode) flag and use \\p{L} to match letters across all scripts." },
    ],
  },
  {
    slug: "cron-syntax-with-examples",
    seoTitle: "Cron Syntax Guide With 20 Working Examples",
    h1: "Cron syntax with examples",
    seoDescription: "Learn the five cron fields, the day-of-month and day-of-week trap, time zone pitfalls and twenty working cron schedules explained plainly.",
    answer: "A standard five-field cron expression specifies minute, hour, day of month, month and day of week in that order, separated by spaces. Toolwright's Cron Explainer parses standard five-field cron plus common macros (@hourly, @daily, @weekly, @monthly, @yearly) and computes upcoming run times in UTC or your local time zone.",
    published: "2026-12-11",
    updated: "2026-12-11",
    tools: ["cron-explainer"],
    sections: [
      {
        heading: "The five fields in order",
        blocks: [
          { type: "p", text: "Every standard Unix crontab schedule has five space-separated fields. Six-field schedules with a leading seconds field (used by Quartz and Spring) or a trailing year field are extensions; Toolwright's Cron Explainer follows standard five-field Vixie cron." },
          { type: "table", caption: "The five fields of a standard cron expression", head: ["Position", "Field", "Allowed values", "Special operators"], rows: [["1", "Minute", "0–59", "* , - /"], ["2", "Hour", "0–23 (24-hour clock)", "* , - /"], ["3", "Day of month", "1–31", "* , - /"], ["4", "Month", "1–12 or JAN–DEC", "* , - /"], ["5", "Day of week", "0–7 or SUN–SAT (0 and 7 are both Sunday)", "* , - /"]] },
          { type: "ul", items: ["* means every allowed value in that field.", ", lists discrete values, such as 1,4,7,10 for quarterly months.", "- defines an inclusive range, such as 1-5 for Monday through Friday.", "/ sets a step interval, such as */15 for every 15 minutes or 0 */2 for every 2 hours."] },
          { type: "tool", slug: "cron-explainer", text: "Test any five-field expression and preview its next run times." },
        ],
      },
      {
        heading: "Two mistakes that catch almost everyone",
        blocks: [
          { type: "p", text: "First, day-of-month and day-of-week are combined with OR, not AND, when both are restricted. In standard Unix cron (and in Toolwright's Cron Explainer), 0 0 13 * 5 does not mean only Friday the 13th. Starting from 2026-12-11T00:00Z, its next two runs are 2026-12-13T00:00Z (the 13th, a Sunday) and 2026-12-18T00:00Z (the next Friday). Some schedulers such as Quartz require ? in one of the two day fields to prevent that ambiguity, so always check your target scheduler's rules." },
          { type: "p", text: "Second, cron has no time zone inside the expression itself. A schedule runs in whatever time zone the host daemon or cloud runner uses (often UTC on servers, or a configured zone where the scheduler supports one). If your runner uses a local zone with daylight saving time, jobs scheduled between 01:00 and 03:00 can be skipped on spring-forward days or run twice on fall-back days. Running production cron jobs in UTC avoids daylight saving surprises." },
        ],
      },
      {
        heading: "Twenty working cron schedules",
        blocks: [
          { type: "p", text: "Every schedule below was parsed and explained directly by Toolwright's Cron Explainer." },
          { type: "table", caption: "Twenty common five-field cron schedules", head: ["Expression", "Plain-English schedule"], rows: [["* * * * *", "Every minute"], ["*/5 * * * *", "Every 5 minutes"], ["*/15 * * * *", "Every 15 minutes"], ["0 * * * *", "Every hour"], ["30 * * * *", "At 30 minutes past the hour"], ["0 */2 * * *", "On the hour, every 2 hours"], ["0 0 * * *", "At 00:00"], ["30 2 * * *", "At 02:30"], ["0 9 * * *", "At 09:00"], ["0 9,17 * * *", "At 09:00 and 17:00"], ["0 9-17 * * 1-5", "Every hour, between 09:00 and 17:00, Monday through Friday"], ["0 9 * * 1-5", "At 09:00, Monday through Friday"], ["0 0 * * 0", "At 00:00, only on Sunday"], ["0 18 * * 5", "At 18:00, only on Friday"], ["0 0 1 * *", "At 00:00, on day 1 of the month"], ["0 0 15 * *", "At 00:00, on day 15 of the month"], ["0 0 1 1,4,7,10 *", "At 00:00, on day 1 of the month, only in January, April, July, and October"], ["0 12 1 1 *", "At 12:00, on day 1 of the month, only in January"], ["0 0 13 * 5", "At 00:00, on day 13 of the month, and on Friday"], ["@hourly", "Every hour"]] },
        ],
      },
      {
        heading: "Macros and scheduler differences",
        blocks: [
          { type: "p", text: "Standard Vixie cron also defines shorthand macros that expand to five-field expressions: @hourly (0 * * * *), @daily and @midnight (0 0 * * *), @weekly (0 0 * * 0), @monthly (0 0 1 * *), and @yearly or @annually (0 0 1 1 *). Toolwright's Cron Explainer supports all seven macros." },
          { type: "p", text: "If your platform uses AWS EventBridge, Quartz or Spring, check whether it expects six fields (seconds first) or uses 1–7 for Sunday–Saturday instead of 0–6. Standard Unix cron, Linux crontab, Kubernetes CronJob and GitHub Actions all use the five-field format covered here." },
        ],
      },
    ],
    faq: [
      { question: "Is Sunday 0 or 7 in cron?", answer: "In standard five-field cron, both 0 and 7 represent Sunday, and 1 through 6 represent Monday through Saturday. Named days (SUN through SAT) are also accepted." },
      { question: "Why did my schedule with both day-of-month and day-of-week fire too often?", answer: "Standard cron treats both day fields as an OR condition when neither is *. For example, 0 0 13 * 5 fires on every 13th of the month and on every Friday, not only Friday the 13th." },
      { question: "Does cron support seconds?", answer: "Standard five-field Unix cron runs at one-minute resolution. Only specific schedulers such as Quartz or Spring add a sixth seconds field." },
    ],
  },
  {
    slug: "base64-explained",
    seoTitle: "Base64 Explained: Size, URL-Safe and Data URIs",
    h1: "Base64 explained",
    seoDescription: "What Base64 encoding is for, why it is not encryption, the 4/3 size overhead, URL-safe Base64 without padding, and when to use data URIs.",
    answer: "Base64 represents arbitrary binary bytes using 64 printable ASCII characters (A-Z, a-z, 0-9, + and /, with = padding) so binary data can travel safely through text-only channels such as JSON, email and HTML. It is an encoding, not encryption, and it expands data by about 33 percent.",
    published: "2026-12-11",
    updated: "2026-12-11",
    tools: ["base64-encoder", "image-to-base64", "url-encoder"],
    sections: [
      {
        heading: "What Base64 is for (and why it is not encryption)",
        blocks: [
          { type: "p", text: "Many protocols and file formats expect plain text: JSON strings, HTTP headers, email bodies (MIME), XML and CSS. Raw binary bytes contain null bytes, control characters and invalid UTF-8 sequences that break those formats. Base64 solves that transport problem by mapping every group of 3 bytes (24 bits) onto four 6-bit characters from a safe ASCII alphabet." },
          { type: "p", text: "Base64 provides zero confidentiality. There is no key and no secret: anyone who sees a Base64 string can reverse it back to the original bytes in milliseconds. Never use Base64 to hide passwords, API keys or personal data." },
          { type: "tool", slug: "base64-encoder", text: "Encode or decode UTF-8 text and URL-safe Base64 locally." },
        ],
      },
      {
        heading: "How the 4/3 size overhead and padding work",
        blocks: [
          { type: "p", text: "Each Base64 character carries 6 bits instead of 8, so every 3 input bytes become 4 output characters — an increase of 33.3 percent before line breaks or headers. When the input byte length is not a multiple of 3, standard Base64 pads the final 4-character block with one or two = signs." },
          { type: "table", caption: "Verified UTF-8 byte lengths and Base64 outputs from Toolwright", head: ["Input text", "UTF-8 bytes", "Standard Base64", "Padding notes"], rows: [["Man", "3", "TWFu", "Divisible by 3, so no padding"], ["Ma", "2", "TWE=", "16 bits -> 3 chars + one ="], ["M", "1", "TQ==", "8 bits -> 2 chars + two =="], ["café", "5", "Y2Fmw6k=", "é takes 2 bytes in UTF-8, so 5 bytes total"]] },
          { type: "p", text: "Notice that Base64 operates on bytes, not JavaScript characters. Because é encodes to two UTF-8 bytes (0xC3 0xA9), the four-letter word café is 5 bytes and encodes to Y2Fmw6k= (8 characters). Toolwright's Base64 Encoder uses UTF-8 encoding via TextEncoder rather than the older browser btoa function, which fails on non-Latin characters." },
        ],
      },
      {
        heading: "URL-safe Base64 and why + and / break links",
        blocks: [
          { type: "p", text: "Standard Base64 uses +, / and =, all of which carry special meaning in URLs and query strings (+ is often decoded as a space, / separates path segments, and = separates keys from values). RFC 4648 section 5 defines URL-safe Base64 (Base64URL), which swaps + for -, swaps / for _, and commonly omits trailing = padding." },
          { type: "p", text: "Running subjects?_d=1>>>?? through Toolwright's Base64 Encoder produces c3ViamVjdHM/X2Q9MT4+Pj8/ in standard Base64 and c3ViamVjdHM_X2Q9MT4-Pj8_ with URL-safe enabled and padding disabled. JWT headers and payloads always use Base64URL without padding so tokens can travel cleanly in query parameters and headers." },
          { type: "p", text: "If you still need to put arbitrary text or standard Base64 inside a URL query parameter, percent-encode it first." },
          { type: "tool", slug: "url-encoder", text: "Percent-encode strings safely for query parameters and links." },
        ],
      },
      {
        heading: "Data URIs: when to inline and when not to",
        blocks: [
          { type: "p", text: "A data URI embeds a file directly inside HTML or CSS using the format data:<mime-type>;base64,<data>. Inlining a tiny 1 KB icon can save an extra HTTP request in an email template or a standalone HTML document." },
          { type: "p", text: "For larger images on a web page, data URIs usually hurt performance: the payload grows by a third, the image cannot be cached separately from the HTML or CSS file, and the browser must parse the text before decoding the pixels. Use data URIs sparingly for very small assets or self-contained documents, and serve normal images as separate files." },
          { type: "tool", slug: "image-to-base64", text: "Convert a small image into a Base64 string or data URI in your browser." },
        ],
      },
    ],
    faq: [
      { question: "Is Base64 encryption?", answer: "No. Base64 is a reversible text encoding with no key. Anyone can decode a Base64 string back to the original bytes immediately." },
      { question: "Why do Base64 strings often end with = or ==?", answer: "Base64 encodes input in 3-byte (24-bit) blocks of 4 characters. When the final block has only 1 or 2 bytes, one or two = characters pad the output to a multiple of 4." },
      { question: "How much bigger does a file get in Base64?", answer: "About 33 percent larger (4 output bytes for every 3 input bytes), plus any optional line breaks or data URI prefix." },
    ],
  },
  {
    slug: "sign-pdf-without-uploading",
    seoTitle: "How to Sign a PDF Without Uploading It",
    h1: "How to sign a PDF without uploading it",
    seoDescription: "Sign a PDF in your browser by drawing, typing or uploading a signature image. Plainly explains visual vs digital signatures. No upload.",
    answer: "To sign a PDF without uploading it, use a browser-based tool that embeds your signature directly into the file on your device. Toolwright's Sign PDF lets you draw, type or upload a signature image, place it on one or many pages and download the signed copy — with an honest reminder that this is a visual signature, not a certificate-based digital signature.",
    published: "2026-12-11",
    updated: "2026-12-11",
    tools: ["sign-pdf", "fill-pdf-form", "protect-pdf"],
    sections: [
      {
        heading: "What a drawn signature is — and is not",
        blocks: [
          { type: "p", text: "Before signing an important document, know the difference between a visual signature and a cryptographic digital signature. Toolwright's Sign PDF places a transparent PNG image of your signature onto the page, much like signing a printed sheet with a pen and scanning it back." },
          { type: "table", caption: "Visual signature vs certificate-based digital signature", head: ["Property", "Visual signature (Sign PDF)", "Certificate-based digital signature"], rows: [["Visible mark on the page", "Yes (drawn, typed or uploaded image)", "Optional visual appearance plus hidden cryptographic block"], ["Uses a signing certificate", "No", "Yes (X.509 certificate tied to a signer or authority)"], ["Detects later edits to the file", "No", "Yes — any byte change invalidates the signature"], ["Can another person copy the mark?", "Yes, anyone with the PDF can copy the image", "Copying the picture does not forge the cryptographic proof"], ["Best used for", "Everyday forms, permissions, rental or HR acknowledgements where a visual mark is accepted", "Regulated contracts, filings or agreements where the law or counterparty requires certified e-signatures"]] },
          { type: "p", text: "One technical warning: if the PDF you open already carries a cryptographic digital signature, Sign PDF detects it and warns you. Adding a signature image modifies the PDF, which invalidates any existing digital signature on the file." },
        ],
      },
      {
        heading: "Sign a PDF in three steps",
        blocks: [
          { type: "ol", items: ["Open Sign PDF and drop your PDF into the box. If it has an open password, unlock it locally in your browser first.", "Make your signature using one of three modes: Draw (with a mouse, finger or stylus), Type (choosing Flowing script, Casual hand or Italic serif using local system fonts), or Upload a picture (PNG, JPG or WebP, with Remove the paper and keep only the ink turned on to strip a white background). Choose Black, Blue or Green ink.", "Drag the signature onto the page preview, resize it with the corner handle (or nudge with the arrow keys and + or -), choose This page, Last page, Every page or Choose pages (for example 1, 3-4), optionally print a date line underneath (up to 80 characters), and click Sign PDF."] },
          { type: "tool", slug: "sign-pdf", text: "Draw, type or upload a signature image and place it on your PDF locally." },
        ],
      },
      {
        heading: "Fill out fields first, and lock the finished copy if needed",
        blocks: [
          { type: "p", text: "Most contracts and forms need more than a signature: dates, addresses, checkboxes and printed names. Fill those in first with Fill PDF Form, which lists interactive form fields by page and also lets you type directly onto flat PDFs that have no form fields. Turning on Flatten the form bakes your entries into permanent page content so they look identical in every PDF viewer." },
          { type: "tool", slug: "fill-pdf-form", text: "Fill interactive PDF form fields or type onto flat pages before signing." },
          { type: "p", text: "If you need to email the finished signed document and want a password on it, pass the signed PDF to Protect PDF. It encrypts the file in your browser with AES-256 and never sends your document or password to a server." },
          { type: "tool", slug: "protect-pdf", text: "Add an AES-256 open password to your signed PDF locally." },
        ],
      },
    ],
    faq: [
      { question: "Is a visual signature added in the browser legally binding?", answer: "That depends on your jurisdiction and what the other party accepts. A visual signature works like signing a printout for everyday forms, but where the law or counterparty requires a certificate-based digital signature or an audit trail, use a certified e-signature service." },
      { question: "Can I sign a photo of my handwritten signature on paper?", answer: "Yes. In Sign PDF choose Upload a picture, drop a clear photo of your signature on white paper, and keep Remove the paper and keep only the ink turned on so only the ink strokes are embedded." },
      { question: "Does signing a PDF upload my contract or my signature?", answer: "No. Page rendering, signature creation and PDF assembly run inside your browser tab, and nothing is sent to a server." },
    ],
  },
  {
    slug: "pdf-to-jpg-which-dpi-to-pick",
    seoTitle: "PDF to JPG: Which DPI Should You Pick?",
    h1: "PDF to JPG: which DPI should you pick?",
    seoDescription: "Choose the right DPI when converting PDF pages to JPG, PNG or WebP. Includes exact A4 pixel sizes for 72 to 300 DPI and file-size tips.",
    answer: "Pick 72 or 96 DPI for quick on-screen thumbnails, 150 DPI for sharing readable documents by email or chat, 200 DPI for dense small print, and 300 DPI for printing. On a standard A4 page (210 by 297 mm), 150 DPI produces a 1,240 by 1,754 pixel image, while 300 DPI produces 2,480 by 3,508 pixels — four times as many pixels.",
    published: "2026-12-11",
    updated: "2026-12-11",
    tools: ["pdf-to-images", "image-compressor"],
    sections: [
      {
        heading: "What DPI means when converting a PDF",
        blocks: [
          { type: "p", text: "PDF pages are measured in points, where 72 points equal 1 inch. An A4 page is 595.28 by 841.89 points (8.27 by 11.69 inches). When you export a page as an image, the DPI (dots per inch) setting decides how many pixels are drawn for every inch of page." },
          { type: "p", text: "Doubling the DPI doubles both the width and the height, which multiplies the pixel count by four. Going from 150 DPI to 300 DPI makes every page four times larger in pixels, slower to draw in a browser tab and much heavier to email." },
        ],
      },
      {
        heading: "A4 pixel sizes for every DPI choice",
        blocks: [
          { type: "p", text: "Toolwright's PDF to Images offers five resolution settings: 72, 96, 150, 200 and 300 DPI. Every pixel dimension below is calculated by the tool's own page-sizing code for an upright A4 page (595.28 by 841.89 points)." },
          { type: "table", caption: "Exact A4 pixel sizes for each DPI setting in PDF to Images", head: ["DPI", "A4 size in pixels", "Megapixels", "Recommended use"], rows: [["72 DPI (screen)", "595 × 842 px", "0.50 MP", "Quick thumbnails, small previews and drafts"], ["96 DPI", "794 × 1,123 px", "0.89 MP", "Slides, web embeds and lightweight previews"], ["150 DPI (sharing)", "1,240 × 1,754 px", "2.17 MP", "Default choice for emailing, messaging and reading on phones or laptops"], ["200 DPI", "1,654 × 2,339 px", "3.87 MP", "Dense spreadsheets, invoices or pages with fine print"], ["300 DPI (print)", "2,480 × 3,508 px", "8.70 MP", "Printing, archiving or feeding pages into OCR"]] },
          { type: "tool", slug: "pdf-to-images", text: "Convert PDF pages to JPG, PNG or WebP at 72 to 300 DPI in your browser." },
        ],
      },
      {
        heading: "JPG, PNG or WebP — and browser memory limits",
        blocks: [
          { type: "p", text: "Resolution is only half of file size; format matters just as much. PDF to Images exports three formats: PNG (lossless, sharpest for text and diagrams, largest files), JPG (lossy, smaller files with a quality slider from 40 to 100, default 90), and WebP (usually the smallest lossy files)." },
          { type: "ul", items: ["Choose JPG or WebP at 150 DPI and quality 80 to 90 when you need readable pages under an email attachment limit.", "Choose PNG at 150 or 200 DPI for diagrams, CAD drawings or crisp small text where JPEG artifacts would stand out.", "PDF to Images caps each page at 16 million pixels so huge architectural posters do not exhaust browser memory (for example, an A1 poster at 300 DPI is scaled down automatically with a note). Runs also cap at 300 MB input, 1,000 pages per run and 800 MB total output."] },
          { type: "p", text: "If you exported high-resolution images and later need smaller copies for an upload form, run the finished pictures through Image Compressor without re-rendering the PDF." },
          { type: "tool", slug: "image-compressor", text: "Shrink exported JPG, PNG or WebP images further in batch." },
          { type: "link", href: "/guides/jpg-vs-png-vs-webp", label: "JPG vs PNG vs WebP", text: "Not sure about the format? Another guide compares the three." },
        ],
      },
    ],
    faq: [
      { question: "Is 150 DPI enough to read text on a phone or laptop?", answer: "Yes. On an A4 page, 150 DPI produces 1,240 by 1,754 pixels, which keeps normal body text crisp on screens while keeping file sizes manageable for email and chat." },
      { question: "Why did a very large poster page come out smaller than 300 DPI?", answer: "Browsers limit canvas memory, so PDF to Images caps every rendered page at 16 million pixels. Standard A4 and US Letter pages render at full 300 DPI without hitting that cap, while poster-sized pages are scaled down with a warning." },
      { question: "Can I convert only specific pages instead of the whole PDF?", answer: "Yes. Type ranges such as 1-3, 5, last into the Pages box in PDF to Images to export only the pages you need." },
    ],
  },
  {
    slug: "how-to-redact-a-pdf-properly",
    seoTitle: "How to Redact a PDF Properly (Not Just Hide)",
    h1: "How to redact a PDF properly",
    seoDescription: "Why drawing a black box over PDF text fails, how rasterising pages removes covered words, and how to verify the redacted file yourself.",
    answer: "Drawing a black rectangle on top of a PDF does not redact it: the covered words stay inside the file and can still be searched, selected and copied. Toolwright's Redact PDF rebuilds every marked page as a flat picture with the boxes painted into the pixels so the covered words are no longer present on those pages, and omits document properties and bookmarks.",
    published: "2026-12-11",
    updated: "2026-12-11",
    tools: ["redact-pdf", "sanitize-pdf", "pdf-metadata-editor"],
    sections: [
      {
        heading: "Why a black rectangle on top is not redaction",
        blocks: [
          { type: "p", text: "A PDF stores text, vector shapes and images as separate drawing instructions. If you open a PDF in an annotation tool and draw a solid black rectangle over a name or account number, the viewer paints the black box after the text — it does not delete the text instructions underneath." },
          { type: "p", text: "Anyone who receives that file can press Ctrl+F (or Cmd+F), drag to select text behind the black box, copy and paste it into a plain text editor, or read it with a PDF-to-text tool. Many public data leaks have happened exactly this way." },
        ],
      },
      {
        heading: "What Toolwright's Redact PDF actually does",
        blocks: [
          { type: "p", text: "To remove covered text reliably in a browser, Toolwright's Redact PDF does not layer boxes over live text. Instead, every page that has a redaction box is rendered to pixels, the boxes (expanded by 1 point on each side and rounded outward to whole pixels) are painted directly into those pixels, and the output PDF replaces that page with the flattened image alone." },
          { type: "table", caption: "Quality presets and limits verified in Redact PDF", head: ["Setting", "Output per rebuilt page", "Trade-off"], rows: [["Smaller file", "150 DPI JPEG (quality 0.85)", "Smallest file; suitable for on-screen review"], ["Balanced", "200 DPI JPEG (quality 0.92)", "Default; crisp text at moderate file size"], ["Sharpest", "300 DPI PNG (lossless)", "Sharpest for printing; largest file size"]] },
          { type: "ul", items: ["Text on rebuilt pages is no longer selectable or searchable because the original text stream and fonts are not copied onto those pages.", "Because Redact PDF builds a fresh PDF document, document properties (title, author, subject, keywords), bookmarks, document-level attachments, scripts and earlier saved versions from the original are not carried over. Links, notes and form fields that sit on a page without a box stay with that page.", "By default (Turn every page into a picture off), pages without a redaction box are copied unchanged so their text stays selectable. Turn Turn every page into a picture on if you want unredacted pages flattened as well (up to 300 rasterised pages and 2,000 boxes per run).", "The Find text to cover panel can search for exact words, email addresses, or phone, ID and account numbers on pages that have selectable text — it cannot search scanned pages without text, and character positions inside a line are an estimate, so always inspect every box visually before running."] },
          { type: "tool", slug: "redact-pdf", text: "Mark sensitive areas, rebuild redacted pages as flat pictures and download locally." },
        ],
      },
      {
        heading: "Check the redacted file before you share it",
        blocks: [
          { type: "ol", items: ["Open the downloaded -redacted.pdf in a separate PDF viewer and look at every redacted page. Make sure no edge of a letter peeks out past a box.", "Press Ctrl+F (or Cmd+F) and search for every word, email address or number you redacted. Confirm zero matches appear on the redacted pages.", "Try dragging across the black boxes to select and copy text, then paste into a blank text editor to verify nothing copies out.", "Check Document Properties in your viewer (or drop the file into PDF Metadata Editor) to confirm no author name, title or hidden comment remains."] },
          { type: "p", text: "If you do not need to black out visible words, but want to strip hidden risks such as scripts, risky actions, attachments, XMP metadata, hidden layers or earlier saved versions while keeping text selectable, use Sanitize PDF instead." },
          { type: "tool", slug: "sanitize-pdf", text: "Inspect and remove scripts, attachments, metadata and hidden layers from a PDF." },
          { type: "tool", slug: "pdf-metadata-editor", text: "Inspect, edit or strip the standard document properties of a PDF." },
        ],
      },
    ],
    faq: [
      { question: "Can anyone recover text hidden with Redact PDF?", answer: "On pages rebuilt as pictures, the covered words and their text operators are not in the output file at all. Still, always inspect the result visually so no partial letter sits outside your box, and turn on Turn every page into a picture if unredacted pages might contain hidden annotations or text." },
      { question: "Why did Redact PDF's search miss text on a scanned page?", answer: "Find text to cover reads the PDF's selectable text layer. A scanned page is only an image with no text layer, so you need to draw redaction boxes on scanned pages by hand." },
      { question: "Does Redact PDF remove document metadata like author and title?", answer: "Yes. Redact PDF writes the output into a new PDF without copying the original title, author, subject, keywords, bookmarks, document-level attachments or earlier saved versions. Links, notes and form fields on a page without a box stay with that page." },
    ],
  },
  {
    slug: "remove-location-data-from-photos",
    seoTitle: "Remove Location Data From Photos Privately",
    h1: "Remove location data from a photo before sharing it",
    seoDescription: "Check a photo for GPS coordinates and camera EXIF data, then strip metadata losslessly from JPEG, PNG and WebP files in your browser.",
    answer: "To remove location data from a photo before sharing it, inspect the file in EXIF Viewer to see whether GPS coordinates are present, then run it through EXIF & Metadata Remover to strip EXIF, GPS, XMP and IPTC blocks losslessly without recompressing the image pixels. Everything runs in your browser and nothing is uploaded.",
    published: "2026-12-11",
    updated: "2026-12-17",
    tools: ["exif-remover", "exif-viewer"],
    sections: [
      {
        heading: "What location and device data sits inside a photo",
        blocks: [
          { type: "p", text: "Modern phone cameras write an EXIF header — and often XMP or IPTC blocks — directly into every picture file. If location tagging was enabled on your phone, that header can hold exact latitude and longitude coordinates down to a few metres, along with the camera make and model, lens, timestamp (DateTimeOriginal) and editing software." },
          { type: "p", text: "You can inspect any photo in seconds without uploading it by dropping it into EXIF Viewer. It reads EXIF, GPS, XMP, IPTC and JFIF fields locally (including JPEG, PNG, WebP and HEIC/HEIF files), flags whether GPS coordinates are present, and lists every field so you know what the file reveals." },
          { type: "tool", slug: "exif-viewer", text: "Check whether a photo contains GPS coordinates, timestamps or camera details." },
          { type: "link", href: "/guides/what-is-exif-data", label: "What EXIF data is", text: "For what the other fields mean, read the longer explanation." },
        ],
      },
      {
        heading: "Why you should strip metadata yourself before sharing",
        blocks: [
          { type: "p", text: "Some social networks and chat apps strip EXIF metadata automatically when they recompress an uploaded photo, while email attachments, cloud-drive links, forums, classifieds and messaging apps sent in \"document\" or \"original quality\" mode frequently keep the original file bytes — GPS coordinates included." },
          { type: "p", text: "Because platform behaviour changes over time and differs between \"send as photo\" and \"send as file\", the reliable habit is to strip metadata yourself before attaching or uploading any photo you care about." },
        ],
      },
      {
        heading: "Strip GPS and EXIF losslessly in two steps",
        blocks: [
          { type: "ol", items: ["Open EXIF & Metadata Remover and drop one or many JPEG, PNG or WebP photos into the box. Nothing is uploaded.", "Leave Keep the embedded color profile turned on so colors look identical (or turn it off if you want ICC color profiles stripped too), review the list of removed metadata blocks and bytes for each file, and download individual cleaned files or Download all (ZIP)."] },
          { type: "table", caption: "What EXIF & Metadata Remover strips per format without re-encoding pixels", head: ["Format", "Metadata removed", "Optional color profile"], rows: [["JPEG", "EXIF and XMP (APP1), Photoshop/IPTC (APP13), comments (COM), Content Credentials (APP11) and other APP metadata markers", "ICC profile (APP2) kept by default; toggle off to remove"], ["PNG", "eXIf, tEXt, zTXt, iTXt, tIME, pHYs, dSIG and iDOT chunks, and Content Credentials (caBX)", "iCCP chunk kept by default; toggle off to remove"], ["WebP", "EXIF and XMP chunks (with VP8X feature flags updated), and Content Credentials (C2PA)", "ICCP chunk kept by default; toggle off to remove"]] },
          { type: "p", text: "Because EXIF & Metadata Remover operates on raw container markers and chunks rather than redrawing the image on a canvas, the compressed pixel data is copied byte for byte with zero quality loss. Afterwards, drop the cleaned copy back into EXIF Viewer to confirm it reports No GPS location and No metadata found." },
          { type: "tool", slug: "exif-remover", text: "Strip GPS, EXIF, XMP and comments from JPEG, PNG and WebP photos losslessly." },
        ],
      },
    ],
    faq: [
      { question: "Does removing GPS location data reduce photo quality?", answer: "No. EXIF & Metadata Remover copies the image pixel data byte for byte and removes only the metadata markers or chunks, so sharpness and compression are unchanged." },
      { question: "Can I clean a whole folder of photos at once?", answer: "Yes. Drop multiple JPEG, PNG or WebP files into EXIF & Metadata Remover and click Download all (ZIP) to save every cleaned copy together." },
      { question: "What if my phone photo is in HEIC format?", answer: "EXIF Viewer can read metadata from HEIC/HEIF files directly, while lossless stripping in EXIF & Metadata Remover supports JPEG, PNG and WebP. Export or save HEIC photos as JPEG or PNG first if you need to strip them here." },
    ],
  },
  {
    slug: "how-to-resize-a-pdf",
    seoTitle: "How to Resize a PDF for Free",
    h1: "How to resize a PDF for free",
    seoDescription: "Resizing a PDF can mean new paper, such as A3 to A4, or a file with fewer megabytes. How to tell which one you need, and the short free way to do each.",
    answer: "To resize a PDF for free, first decide what has to change. For another paper size, such as A4 or Letter, open the file in Resize PDF Pages, choose the size and download. For a smaller file that fits an email or an upload form, use Compress PDF instead. Neither needs an account, and neither uploads the file.",
    published: "2026-12-19",
    updated: "2026-12-19",
    tools: ["resize-pdf", "compress-pdf", "crop-pdf", "split-pdf"],
    sections: [
      {
        heading: "Which kind of resizing do you need?",
        blocks: [
          { type: "p", text: "The word covers two jobs that have nothing to do with each other. A page has a size in millimetres or inches, and a file has a size in kilobytes or megabytes. Changing one leaves the other almost as it was: a two-page A3 test file of 40 KB was still 40 KB after we made its pages A4, because the pictures inside kept every pixel." },
          { type: "table", caption: "Paper size or file size", head: ["What you see", "What to change"], rows: [["The printer cuts off the edges or asks for other paper", "The page size"], ["Pages in one PDF have different sizes", "The page size"], ["An email or a form says the file is too large", "The file size"], ["The PDF is slow to send or open", "The file size"], ["There is too much white space round the text", "Neither: crop the margins"]] },
        ],
      },
      {
        heading: "Change the page size",
        blocks: [
          { type: "ol", items: ["Open Resize PDF Pages and drop the PDF in. The line above the preview says what size the page is now.", "Choose the new size. It has A4, A3, A5, US Letter, US Legal, Tabloid and a size of your own.", "Leave Content on Fit unless you have a reason to change it. Fit scales the page so nothing is cut off.", "Look at the preview, press Resize PDF and download the new file."] },
          { type: "tool", slug: "resize-pdf", text: "Put the pages on another paper size." },
          { type: "p", text: "Text stays text, so it can still be selected and searched. Going to smaller paper makes the letters smaller too, so check that the smallest print is still readable before you print a stack." },
          { type: "link", href: "/convert/pdf-to-a4", label: "Make a PDF A4", text: "If A4 is all you need, there is a page with it already chosen." },
        ],
      },
      {
        heading: "Make the file smaller",
        blocks: [
          { type: "ol", items: ["Open Compress PDF and drop the PDF in.", "Keep the mode on Keep text, so the words stay selectable.", "If you have a limit to meet, switch Goal to Target size and enter it. Otherwise choose a strength.", "Compare the new size with the old one, then download."] },
          { type: "tool", slug: "compress-pdf", text: "Bring the megabytes down." },
          { type: "p", text: "Most of the weight of a large PDF is in photos and scans. A PDF of plain text is small already, and no tool can take much off it. If the file is still too large, split it and send it in parts." },
          { type: "link", href: "/guides/reduce-pdf-size-under-1-mb", label: "Get a PDF under 1 MB", text: "For a strict limit, follow the longer guide, step by step." },
        ],
      },
      {
        heading: "When you need both",
        blocks: [
          { type: "p", text: "Change the paper first and compress last. Compressing is the step that gives up detail, so do it once, on the finished document. If you also want to trim wide margins, crop before you resize: the content then fills more of the new page." },
          { type: "tool", slug: "crop-pdf", text: "Trim the white border before you resize." },
        ],
      },
    ],
    faq: [
      { question: "Can I resize a PDF without installing a program?", answer: "Yes. Both tools here run in an ordinary browser on a computer or a phone, and neither asks for an account." },
      { question: "Does resizing a PDF lower its quality?", answer: "Changing the page size does not: text and drawings are scaled as shapes and pictures keep their pixels. Making the file smaller usually does lower the quality of photos, and the tool lets you choose how far to go." },
      { question: "Can I resize only one page of a PDF?", answer: "Yes. In Resize PDF Pages, set Pages to Selected pages and type the page numbers. The other pages keep their size." },
    ],
  },
  {
    slug: "how-to-make-a-gif-shorter",
    seoTitle: "How to Make a GIF Shorter: Cut or Speed Up",
    h1: "How to make a GIF shorter",
    seoDescription: "Two ways to shorten a GIF: cut frames off the start or end, or play it faster. What each does to the length and the file size, with measured numbers.",
    answer: "To make a GIF shorter, open it in GIF Editor and either cut it or speed it up. To cut it, set First frame and Last frame to the part you want. To keep every frame but finish sooner, set Timing to Change the speed and enter 2 for half the length. Press Apply, check the result and download it.",
    published: "2026-12-19",
    updated: "2026-12-19",
    tools: ["gif-editor", "video-to-gif", "gif-maker"],
    sections: [
      {
        heading: "Cut the start or the end",
        blocks: [
          { type: "p", text: "Cutting is the right choice when the GIF has a slow beginning, a long pause at the end or a part nobody needs. A GIF is a row of pictures called frames, and the editor cuts by frame number, not by seconds." },
          { type: "ol", items: ["Open GIF Editor and drop your GIF in. Under the picture it shows the number of frames and the length in seconds.", "Set First frame and Last frame to the part you want to keep.", "Press Apply and watch the result next to the original.", "Move the numbers and press Apply again until it starts and stops in the right place, then download."] },
          { type: "tool", slug: "gif-editor", text: "Cut or speed up a GIF. It is not uploaded." },
          { type: "p", text: "To turn seconds into a frame number, divide the number of frames by the length. A GIF with 40 frames that lasts 4 seconds has 10 frames a second, so the first second ends at frame 10. This works when every frame is shown for the same time, which is usual but not certain." },
        ],
      },
      {
        heading: "Play it faster instead",
        blocks: [
          { type: "p", text: "If everything in the GIF matters and it only feels slow, set Timing to Change the speed. A speed of 2 halves the length, and 1.5 takes off a third. Every frame is still there, so the file does not get smaller." },
          { type: "p", text: "There is a floor. The editor keeps every frame on screen for at least 20 milliseconds, because browsers show shorter delays as a much longer one. A GIF that already runs at 25 frames a second can only be made twice as fast." },
        ],
      },
      {
        heading: "What each change does",
        blocks: [
          { type: "table", caption: "One test GIF, 160 × 120 pixels, measured 19 December 2026", head: ["Change", "Frames", "Length", "File size"], rows: [["None", "40", "4 s", "294 KB"], ["Keep frames 11 to 30", "20", "2 s", "147 KB"], ["Speed 2×", "40", "2 s", "294 KB"], ["Keep one frame in every 2", "20", "4 s", "143 KB"], ["One frame in every 2, and speed 2×", "20", "2 s", "143 KB"]] },
          { type: "p", text: "Note the fourth row. Keep one frame in every 2 makes the file smaller but not the GIF shorter: each frame that stays is shown for twice as long, so the movement keeps its pace and looks a little less smooth. Your own file will give other sizes, but the pattern is the same." },
        ],
      },
      {
        heading: "If you still have the video",
        blocks: [
          { type: "p", text: "When the GIF came from a video, go back to the video. Picking the right few seconds before making the GIF gives a better picture than cutting a finished GIF, because the colours are reduced only once, for the frames you keep." },
          { type: "tool", slug: "video-to-gif", text: "Make a new GIF from the right part of the video." },
        ],
      },
    ],
    faq: [
      { question: "Can I cut a piece out of the middle of a GIF?", answer: "Not in one step. GIF Editor keeps one run of frames. You can save every frame as PNG, remove the ones you do not want and build the GIF again with GIF Maker." },
      { question: "Does trimming a GIF lower its quality?", answer: "Slightly, at most. The editor chooses up to 256 colours again when it saves, which can change soft colour fades a little. The size in pixels stays the same unless you set a new width." },
      { question: "Why does my GIF still loop?", answer: "Length and looping are separate. Turn off Play forever and enter how many times it should play." },
    ],
  },
];

export function getGuide(slug: string): Guide | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
