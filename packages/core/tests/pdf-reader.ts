/** Reader lifecycle for integration tests, resolved from core's declared PDF.js dependency. */
export async function openPdfForRead(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, verbosity: 0 });
  const doc = await task.promise;
  return { getPage: doc.getPage.bind(doc), destroy: () => task.destroy() };
}
