ObjC.import("Foundation");
ObjC.import("AppKit");
ObjC.import("PDFKit");

function unwrap(value) {
  return ObjC.unwrap(value);
}

function fail(message) {
  throw new Error(message);
}

function run(argv) {
  if (argv.length < 3) {
    fail("Usage: render-pdf-pages.js INPUT_PDF OUTPUT_DIRECTORY MAX_WIDTH");
  }

  const inputPath = String(argv[0]);
  const outputDirectory = String(argv[1]);
  const maxWidth = Number(argv[2]);
  if (!Number.isFinite(maxWidth) || maxWidth < 320) {
    fail("MAX_WIDTH must be at least 320 pixels.");
  }

  const fileManager = $.NSFileManager.defaultManager;
  const created = Ref();
  fileManager.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(
    outputDirectory,
    true,
    $({}),
    created,
  );

  const documentUrl = $.NSURL.fileURLWithPath(inputPath);
  const document = $.PDFDocument.alloc.initWithURL(documentUrl);
  if (!document) {
    fail("PDFKit could not open the source PDF.");
  }

  const pageCount = Number(document.pageCount);
  const manifest = [];
  for (let index = 0; index < pageCount; index += 1) {
    const page = document.pageAtIndex(index);
    // Crop box matches the region shown by normal PDF viewers.
    const bounds = page.boundsForBox(1);
    const sourceWidth = Number(bounds.size.width);
    const sourceHeight = Number(bounds.size.height);
    if (!(sourceWidth > 0) || !(sourceHeight > 0)) {
      fail(`Page ${index + 1} has invalid dimensions.`);
    }

    const scale = Math.min(2.5, maxWidth / sourceWidth);
    const pixelWidth = Math.max(1, Math.round(sourceWidth * scale));
    const pixelHeight = Math.max(1, Math.round(sourceHeight * scale));
    const bitmap = $.NSBitmapImageRep.alloc
      .initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
        null,
        pixelWidth,
        pixelHeight,
        8,
        4,
        true,
        false,
        $.NSDeviceRGBColorSpace,
        0,
        0,
      );
    if (!bitmap) {
      fail(`Could not allocate a bitmap for page ${index + 1}.`);
    }

    const graphicsContext = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(bitmap);
    $.NSGraphicsContext.saveGraphicsState;
    $.NSGraphicsContext.currentContext = graphicsContext;
    const cg = graphicsContext.CGContext;
    $.CGContextSetRGBFillColor(cg, 1, 1, 1, 1);
    $.CGContextFillRect(cg, $.CGRectMake(0, 0, pixelWidth, pixelHeight));
    $.CGContextSaveGState(cg);
    $.CGContextScaleCTM(cg, scale, scale);
    $.CGContextTranslateCTM(cg, -Number(bounds.origin.x), -Number(bounds.origin.y));
    page.drawWithBoxToContext(1, cg);
    $.CGContextRestoreGState(cg);
    $.NSGraphicsContext.restoreGraphicsState;

    const pngData = bitmap.representationUsingTypeProperties(
      $.NSBitmapImageFileTypePNG,
      $({}),
    );
    const fileName = `page-${String(index + 1).padStart(4, "0")}.png`;
    const outputPath = $(outputDirectory).stringByAppendingPathComponent(fileName);
    if (!pngData.writeToFileAtomically(outputPath, true)) {
      fail(`Could not write page ${index + 1}.`);
    }
    manifest.push({
      page: index + 1,
      file: fileName,
      width: pixelWidth,
      height: pixelHeight,
    });
  }

  return JSON.stringify({ pageCount, pages: manifest });
}
