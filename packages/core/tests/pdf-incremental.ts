/**
 * Saves a change the way an editor does: by adding it to the end of the file, so the earlier version is still in the
 * bytes. The file must be a classic one (saved without object streams), and the object is replaced by a stream.
 */
export function appendRevision(bytes: Uint8Array, objectNumber: number, streamText: string): Uint8Array {
  const text = Buffer.from(bytes).toString("latin1");
  const previous = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(text)?.[1]);
  const size = Number([...text.matchAll(/\/Size (\d+)/g)].at(-1)?.[1]);
  const root = [...text.matchAll(/\/Root (\d+ \d+ R)/g)].at(-1)?.[1];
  if (!Number.isFinite(previous) || !Number.isFinite(size) || !root) throw new Error("This helper needs a file saved without object streams.");
  const object = `\n${objectNumber} 0 obj\n<< /Length ${streamText.length} >>\nstream\n${streamText}\nendstream\nendobj\n`;
  const objectOffset = bytes.length + 1;
  const xrefOffset = bytes.length + object.length;
  const xref = `xref\n${objectNumber} 1\n${String(objectOffset).padStart(10, "0")} 00000 n \ntrailer\n<< /Size ${size} /Root ${root} /Prev ${previous} >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.concat([Buffer.from(bytes), Buffer.from(object + xref, "latin1")]));
}
