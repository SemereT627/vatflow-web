/**
 * Reads the text off a receipt photo inside the browser: the photo is never
 * uploaded. The reader and its English and Amharic data are served from
 * /ocr, copied there by scripts/copy-ocr.mjs, and download on first use.
 */
export async function readReceiptPhoto(file: File, onProgress: (percent: number) => void): Promise<string> {
  const image = await prepare(file);
  const { createWorker, PSM } = await import("tesseract.js");
  const worker = await createWorker(["eng", "amh"], 1, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr",
    langPath: "/ocr",
    logger: (m) => m.status === "recognizing text" && onProgress(Math.round(m.progress * 100)),
  });
  try {
    // Keeps each item on one line with its price, and copes with ruled tables (SINGLE_BLOCK doesn't).
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN });
    return (await worker.recognize(image)).data.text;
  } finally {
    await worker.terminate();
  }
}

/** Grey, and sized so the print is neither tiny nor slow to read. */
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const photo = await createImageBitmap(file);
  const scale = Math.min(2, 2000 / Math.max(photo.width, photo.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(photo.width * scale);
  canvas.height = Math.round(photo.height * scale);
  const context = canvas.getContext("2d")!;
  context.drawImage(photo, 0, 0, canvas.width, canvas.height);
  photo.close();
  // By hand: Safari has no canvas filter.
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grey = pixels.data[i] * 0.3 + pixels.data[i + 1] * 0.59 + pixels.data[i + 2] * 0.11;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = grey;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}
