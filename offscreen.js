let canvas = null;
let context = null;
let cssWidth = 0;
let cssHeight = 0;
let scale = 1;
let objectUrls = [];

const encoder = new TextEncoder();
const encodeText = (value) => encoder.encode(value);

function concatenate(parts) {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;

  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }

  return result;
}

function canvasToBlob(sourceCanvas, mimeType, quality) {
  return new Promise((resolve, reject) => {
    sourceCanvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("Canvas encoding returned no image.")),
      mimeType,
      quality
    );
  });
}

function retainObjectUrl(blob) {
  const url = URL.createObjectURL(blob);
  objectUrls.push(url);
  return url;
}

// Build a dependency-free PDF. Each page contains one JPEG slice of the
// stitched canvas, fitted within a US Letter page with a small margin.
async function createPdfBlob() {
  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 18;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;
  const sliceHeight = Math.max(
    1,
    Math.floor((canvas.width * usableHeight) / usableWidth)
  );
  const pages = [];

  for (let y = 0; y < canvas.height; y += sliceHeight) {
    const height = Math.min(sliceHeight, canvas.height - y);
    const pageCanvas = document.createElement("canvas");
    pageCanvas.width = canvas.width;
    pageCanvas.height = height;

    pageCanvas
      .getContext("2d")
      .drawImage(canvas, 0, y, canvas.width, height, 0, 0, canvas.width, height);

    const jpegBlob = await canvasToBlob(pageCanvas, "image/jpeg", 0.92);
    pages.push({
      jpeg: new Uint8Array(await jpegBlob.arrayBuffer()),
      width: pageCanvas.width,
      height: pageCanvas.height
    });
  }

  const objects = [];
  const pageReferences = pages.map((_, index) => `${3 + index * 3} 0 R`).join(" ");

  objects[1] = encodeText("<< /Type /Catalog /Pages 2 0 R >>");
  objects[2] = encodeText(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pageReferences}] >>`
  );

  pages.forEach((page, index) => {
    const pageObject = 3 + index * 3;
    const imageObject = pageObject + 1;
    const contentObject = pageObject + 2;
    const renderedHeight = (usableWidth * page.height) / page.width;
    const renderedY = pageHeight - margin - renderedHeight;

    objects[pageObject] = encodeText(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] ` +
        `/Resources << /XObject << /Im${index} ${imageObject} 0 R >> >> ` +
        `/Contents ${contentObject} 0 R >>`
    );

    objects[imageObject] = concatenate([
      encodeText(
        `<< /Type /XObject /Subtype /Image /Width ${page.width} ` +
          `/Height ${page.height} /ColorSpace /DeviceRGB ` +
          `/BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`
      ),
      page.jpeg,
      encodeText("\nendstream")
    ]);

    const drawingCommand =
      `q\n${usableWidth} 0 0 ${renderedHeight.toFixed(3)} ` +
      `${margin} ${renderedY.toFixed(3)} cm\n/Im${index} Do\nQ\n`;
    const commandBytes = encodeText(drawingCommand);

    objects[contentObject] = concatenate([
      encodeText(`<< /Length ${commandBytes.length} >>\nstream\n`),
      commandBytes,
      encodeText("endstream")
    ]);
  });

  const header = concatenate([
    encodeText("%PDF-1.4\n%"),
    new Uint8Array([226, 227, 207, 211]),
    encodeText("\n")
  ]);
  const outputParts = [header];
  const offsets = [0];
  let currentOffset = header.length;

  for (let index = 1; index < objects.length; index += 1) {
    offsets[index] = currentOffset;
    const objectBytes = concatenate([
      encodeText(`${index} 0 obj\n`),
      objects[index],
      encodeText("\nendobj\n")
    ]);
    outputParts.push(objectBytes);
    currentOffset += objectBytes.length;
  }

  const xrefOffset = currentOffset;
  let xref = `xref\n0 ${objects.length}\n0000000000 65535 f \n`;

  for (let index = 1; index < objects.length; index += 1) {
    xref += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }

  outputParts.push(
    encodeText(
      xref +
        `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\n` +
        `startxref\n${xrefOffset}\n%%EOF\n`
    )
  );

  return new Blob([concatenate(outputParts)], { type: "application/pdf" });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const recognizedMessage =
    message.type?.startsWith("STITCH_") ||
    message.type === "EXPORT_IMAGE" ||
    message.type === "EXPORT_PDF";

  if (!recognizedMessage) return;

  (async () => {
    if (message.type === "STITCH_BEGIN") {
      cssWidth = message.width;
      cssHeight = message.height;
      canvas = null;
      context = null;

      for (const url of objectUrls) URL.revokeObjectURL(url);
      objectUrls = [];
      sendResponse({ ok: true });
      return;
    }

    if (message.type === "STITCH_FRAME") {
      const blob = await (await fetch(message.dataUrl)).blob();
      const bitmap = await createImageBitmap(blob);

      if (!canvas) {
        scale = bitmap.height / message.cssViewportHeight;
        const contentWidth = Math.min(bitmap.width, Math.round(cssWidth * scale));
        canvas = document.createElement("canvas");
        canvas.width = contentWidth;
        canvas.height = Math.ceil(cssHeight * scale);

        if (canvas.width > 32767 || canvas.height > 32767) {
          throw new Error(
            `Canvas ${canvas.width} x ${canvas.height} exceeds Chrome's ` +
              "32767 pixel limit. Reduce page zoom."
          );
        }

        context = canvas.getContext("2d");
        if (!context) throw new Error("Could not create 2D canvas context.");
      }

      const destinationY = Math.round(message.cssY * scale);
      const sourceHeight = Math.min(bitmap.height, canvas.height - destinationY);

      context.drawImage(
        bitmap,
        0,
        0,
        canvas.width,
        sourceHeight,
        0,
        destinationY,
        canvas.width,
        sourceHeight
      );

      bitmap.close();
      sendResponse({ ok: true });
      return;
    }

    if (!canvas) throw new Error("No completed capture is held in memory.");

    if (message.type === "EXPORT_IMAGE") {
      const mimeType = message.format === "jpeg" ? "image/jpeg" : "image/png";
      const blob = await canvasToBlob(canvas, mimeType, message.quality ?? 0.92);

      sendResponse({
        ok: true,
        url: retainObjectUrl(blob),
        width: canvas.width,
        height: canvas.height,
        bytes: blob.size
      });
      return;
    }

    if (message.type === "EXPORT_PDF") {
      const blob = await createPdfBlob();
      sendResponse({
        ok: true,
        url: retainObjectUrl(blob),
        width: canvas.width,
        height: canvas.height,
        bytes: blob.size
      });
    }
  })().catch((error) => {
    sendResponse({ ok: false, error: error.stack || error.message });
  });

  return true;
});
