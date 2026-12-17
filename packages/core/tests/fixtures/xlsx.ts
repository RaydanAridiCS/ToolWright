import { strToU8, zipSync } from "fflate";

export const MAIN =
  'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export interface Made {
  /** The XML inside <sheetData>, one per sheet, or a whole worksheet when it starts with "<worksheet". */
  sheets: string[];
  names?: string[];
  states?: string[];
  strings?: string;
  styles?: string;
  date1904?: boolean;
  extra?: Record<string, Uint8Array>;
}

/** A workbook as Excel writes it, made by hand so that every kind of cell can be tested. */
export function workbook(made: Made): Uint8Array<ArrayBuffer> {
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    ),
    "_rels/.rels": strToU8(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0"?><workbook ${MAIN} xmlns:r="${REL}"><workbookPr${made.date1904 ? ' date1904="1"' : ""}/><sheets>${made.sheets
        .map(
          (_, i) =>
            `<sheet name="${made.names?.[i] ?? `Sheet${i + 1}`}" sheetId="${i + 1}"${made.states?.[i] ? ` state="${made.states[i]}"` : ""} r:id="rId${i + 1}"/>`,
        )
        .join("")}</sheets><extLst><ext><x15:workbookPr chartTrackingRefBase="1"/></ext></extLst></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<Relationships>${made.sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId90" Type="${REL}/sharedStrings" Target="/xl/sharedStrings.xml"/><Relationship Id="rId91" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ),
    ...(made.strings
      ? {
          "xl/sharedStrings.xml": strToU8(`<sst ${MAIN}>${made.strings}</sst>`),
        }
      : {}),
    ...(made.styles
      ? {
          "xl/styles.xml": strToU8(
            `<styleSheet ${MAIN}>${made.styles}</styleSheet>`,
          ),
        }
      : {}),
    ...made.extra,
  };
  made.sheets.forEach((xml, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(
      xml.startsWith("<worksheet")
        ? xml
        : `<worksheet ${MAIN}><sheetData>${xml}</sheetData></worksheet>`,
    );
  });
  return zipSync(files) as Uint8Array<ArrayBuffer>;
}

/** Styles: 1 = day, 2 = day and time, 3 = time, 4 = [h]:mm, 5 = 00000, 6 = money, 7 = dd.mm.yyyy. */
export const STYLES =
  '<numFmts count="4"><numFmt numFmtId="164" formatCode="[h]:mm"/><numFmt numFmtId="165" formatCode="00000"/><numFmt numFmtId="166" formatCode="&quot;EUR&quot;\\ #,##0.00"/><numFmt numFmtId="167" formatCode="dd\\.mm\\.yyyy"/></numFmts>' +
  '<cellStyleXfs><xf numFmtId="14"/></cellStyleXfs>' +
  `<cellXfs>${[0, 14, 22, 21, 164, 165, 166, 167].map((id) => `<xf numFmtId="${id}" applyNumberFormat="1"/>`).join("")}</cellXfs>`;
