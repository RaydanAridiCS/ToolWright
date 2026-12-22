import { readCsv, type CsvTable, type ReadCsvOptions } from "@toolwright/core/csv-table";
import { decodeText, type LegacyEncoding, type TextEncodingName } from "@toolwright/core/text-encoding";
import { tableInfo, type CsvInfo } from "./csv-info";

export interface CsvReadOptions extends ReadCsvOptions {
  /** How to read a file that is not UTF-8. */
  legacy?: LegacyEncoding;
}

/** One CSV file in a worker. It can be read again with other settings, without sending it again. */
export class CsvSource {
  private source: Blob | string = "";
  private decoded: { text: string; encoding: TextEncodingName | null; legacy?: LegacyEncoding } | null = null;

  /** Without a source, the file that is already here is read again. */
  async read(source: Blob | string | null, options: CsvReadOptions): Promise<{ table: CsvTable; info: CsvInfo }> {
    if (source !== null) {
      this.source = source;
      this.decoded = null;
    }
    if (typeof this.source === "string") this.decoded = { text: this.source, encoding: null };
    else if (!this.decoded || this.decoded.legacy !== options.legacy) this.decoded = { ...decodeText(new Uint8Array(await this.source.arrayBuffer()), options.legacy), legacy: options.legacy };
    const table = readCsv(this.decoded.text, options);
    return { table, info: tableInfo(table, this.decoded.encoding) };
  }
}
