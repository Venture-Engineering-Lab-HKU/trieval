ObjC.import("Foundation");
ObjC.import("PDFKit");

function run(argv) {
  if (argv.length !== 1) {
    throw new Error("Usage: inspect-pdf.js INPUT_PDF");
  }

  const documentUrl = $.NSURL.fileURLWithPath(String(argv[0]));
  const document = $.PDFDocument.alloc.initWithURL(documentUrl);
  if (!document) {
    throw new Error("PDFKit could not open the source PDF.");
  }

  const pageCount = Number(document.pageCount);
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    throw new Error("PDFKit found no readable pages.");
  }
  return JSON.stringify({ pageCount });
}
