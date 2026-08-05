ObjC.import("Foundation");
ObjC.import("PDFKit");

function run(argv) {
  if (argv.length !== 2) {
    throw new Error("Usage: extract-pdf-text-pdfkit.js INPUT_PDF OUTPUT_TEXT");
  }

  const inputPath = String(argv[0]);
  const outputPath = String(argv[1]);
  const document = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(inputPath));
  if (!document) {
    throw new Error("PDFKit could not open the source PDF.");
  }

  const pageCount = Number(document.pageCount);
  const pages = [];
  for (let index = 0; index < pageCount; index += 1) {
    const page = document.pageAtIndex(index);
    const pageText = page.string;
    pages.push(pageText ? ObjC.unwrap(pageText) : "");
  }

  const text = pages.join("\n\n--- PAGE BREAK ---\n\n");
  const error = Ref();
  const wrote = $(text).writeToFileAtomicallyEncodingError(
    outputPath,
    true,
    $.NSUTF8StringEncoding,
    error,
  );
  if (!wrote) {
    throw new Error(`Could not write extracted text: ${ObjC.unwrap(error[0].localizedDescription)}`);
  }

  return JSON.stringify({
    inputPath,
    outputPath,
    pageCount,
    characters: text.length,
    blankPages: pages
      .map((page, index) => ({ page: index + 1, blank: page.trim().length === 0 }))
      .filter((entry) => entry.blank)
      .map((entry) => entry.page),
  });
}
