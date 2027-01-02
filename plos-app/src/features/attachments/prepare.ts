import { fitWithin, isPicture, triesPng } from "./rules";

/**
 * Redraws a picture before upload (B-02): upright, at most 2,400 px on its longest side,
 * and without any of the original's metadata, such as where it was taken. So every
 * picture goes through here, small ones too. Anything else is returned as it is.
 */
export async function prepareFile(file: File): Promise<Blob> {
  if (!isPicture(file.type)) return file;
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, fitWithin(picture.width, picture.height));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    // Transparent parts would turn black as a JPEG. This is picture data, not a UI colour.
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const jpeg = await encode(canvas, "image/jpeg");
    if (!triesPng(file.type, file.size, jpeg.size)) return jpeg;
    const png = await encode(canvas, "image/png");
    return png.size < jpeg.size ? png : jpeg;
  } finally {
    picture.close();
  }
}

function encode(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode"))), type, 0.85);
  });
}
