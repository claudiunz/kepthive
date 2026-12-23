// Runs in the browser and on the server.

/** The largest picture a save takes. next.config.ts allows for it too. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const TOO_LARGE = "That picture is over 5 MB. Try a smaller one.";

// The formats AI models read.
const READABLE = ["image/jpeg", "image/png", "image/webp"];

// Enough to read the text in a screenshot. By area rather than width, so tall
// screenshots of a whole page stay readable.
const MAX_PIXELS = 2_500_000;
const SMALL_BYTES = 1024 * 1024;

/**
 * Makes a picture small enough to upload and quick for the AI to read, in the
 * browser. One that's small already, or that the browser can't open, is
 * returned as it is.
 */
export async function shrinkPicture(file: File) {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return file;
  try {
    const scale = Math.min(
      1,
      Math.sqrt(MAX_PIXELS / (picture.width * picture.height)),
    );
    if (scale === 1 && file.size <= SMALL_BYTES && READABLE.includes(file.type))
      return file;

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    // JPEG has no transparency: without this, see-through parts turn black.
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, "image/jpeg", 0.85),
    );
    return blob
      ? new File([blob], "screenshot.jpg", { type: "image/jpeg" })
      : file;
  } finally {
    picture.close();
  }
}
