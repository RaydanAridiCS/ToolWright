import { strToU8, zipSync } from "fflate";

/**
 * A small but real .pptx, written by hand so tests need no PowerPoint library. Slide 1: a centred title and subtitle.
 * Slide 2: a title, a body placeholder with nested bullets, a numbered list, bold and a link, a table, a picture with
 * alt text, and speaker notes holding a private number. Slide 3 is hidden. The slide order in presentation.xml is not
 * the order of the file names, as in real decks after slides are moved.
 */
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const xml = (body: string) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${body}`);
const rels = (items: string) => xml(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`);
const at = (x: number, y: number) => `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="8000000" cy="1000000"/></a:xfrm></p:spPr>`;
const shape = (ph: string, paragraphs: string, x = 457200, y = 1600000) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Shape"/><p:cNvSpPr/><p:nvPr>${ph}</p:nvPr></p:nvSpPr>${at(x, y)}<p:txBody><a:bodyPr/>${paragraphs}</p:txBody></p:sp>`;
const p = (text: string, pPr = "") => `<a:p>${pPr}<a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p>`;
const slide = (tree: string, show = "") => xml(`<p:sld ${NS}${show}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${tree}</p:spTree></p:cSld></p:sld>`);
const cell = (text: string) => `<a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>${text}</a:t></a:r></a:p></a:txBody></a:tc>`;

export function samplePptx(): Uint8Array {
  const title1 = shape('<p:ph type="ctrTitle"/>', p("Launch plan"), 457200, 2000000);
  const subtitle = shape('<p:ph type="subTitle" idx="1"/>', p("Spring 2027"), 457200, 3500000);
  const footer = shape('<p:ph type="sldNum" sz="quarter" idx="12"/>', p("1"), 7000000, 6300000);

  const title2 = shape('<p:ph type="title"/>', p("Goals &amp; risks"), 457200, 300000);
  const body = shape('<p:ph idx="1"/>', [
    `<a:p><a:r><a:t xml:space="preserve">Grow </a:t></a:r><a:r><a:rPr b="1"/><a:t>signups</a:t></a:r><a:r><a:t xml:space="preserve"> by 20%</a:t></a:r></a:p>`,
    p("In every region", '<a:pPr lvl="1"/>'),
    `<a:p><a:r><a:t xml:space="preserve">Read </a:t></a:r><a:r><a:rPr><a:hlinkClick r:id="rIdLink"/></a:rPr><a:t>the brief</a:t></a:r></a:p>`,
    p("Hire two engineers", '<a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr>'),
    p("Open the Berlin office", '<a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr>'),
  ].join(""), 457200, 1500000);
  const table = `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="457200" y="4200000"/><a:ext cx="8000000" cy="1000000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tr h="370840">${cell("Market")}${cell("Target")}</a:tr><a:tr h="370840">${cell("Germany")}${cell("1,200")}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  const picture = `<p:pic><p:nvPicPr><p:cNvPr id="5" name="Picture" descr="Map of the three regions"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImage"/></p:blipFill>${at(457200, 5600000)}</p:pic>`;
  const notes = xml(`<p:notes ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shape('<p:ph type="sldImg"/>', "")}${shape('<p:ph type="body" idx="1"/>', p("Mention the private figure 98765.") + p("Then take questions."))}</p:spTree></p:cSld></p:notes>`);

  return zipSync({
    "[Content_Types].xml": xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>'),
    "_rels/.rels": rels(`<Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/>`),
    "ppt/presentation.xml": xml(`<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/><p:sldId id="258" r:id="rId4"/></p:sldIdLst></p:presentation>`),
    "ppt/_rels/presentation.xml.rels": rels(`<Relationship Id="rId2" Type="${REL}/slide" Target="slides/slide3.xml"/><Relationship Id="rId3" Type="${REL}/slide" Target="slides/slide1.xml"/><Relationship Id="rId4" Type="${REL}/slide" Target="/ppt/slides/slide2.xml"/>`),
    "ppt/slides/slide3.xml": slide(footer + subtitle + title1),
    "ppt/slides/slide1.xml": slide(title2 + body + table + picture),
    "ppt/slides/_rels/slide1.xml.rels": rels(`<Relationship Id="rIdLink" Type="${REL}/hyperlink" Target="https://example.com/brief" TargetMode="External"/><Relationship Id="rIdImage" Type="${REL}/image" Target="../media/image1.png"/><Relationship Id="rIdNotes" Type="${REL}/notesSlide" Target="../notesSlides/notesSlide1.xml"/>`),
    "ppt/notesSlides/notesSlide1.xml": notes,
    "ppt/slides/slide2.xml": slide(shape('<p:ph type="title"/>', p("Backup numbers")), ' show="0"'),
    "ppt/media/image1.png": new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
  });
}
