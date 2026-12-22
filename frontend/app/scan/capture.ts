/** Size of the on-screen guide, as fractions of the camera view. */
export const GUIDE = { width: 0.62, height: 0.46 };

/** Extra photo kept around the guide: the white of the eye is used to check the lighting. */
const MARGIN = 1.35;

const FRAMES = 5;
const FRAME_GAP_MS = 160;

/**
 * The part of the video frame the user has lined up, in video pixels.
 * The view shows the video with object-fit: cover, magnified by `zoom`.
 */
export function guideRegion(
  video: { width: number; height: number },
  view: { width: number; height: number },
  zoom: number,
) {
  const scale =
    Math.max(view.width / video.width, view.height / video.height) * zoom;
  const width = Math.min(video.width, (view.width * GUIDE.width * MARGIN) / scale);
  const height = Math.min(
    video.height,
    (view.height * GUIDE.height * MARGIN) / scale,
  );
  return {
    x: (video.width - width) / 2,
    y: (video.height - height) / 2,
    width,
    height,
  };
}

function toJpeg(
  source: CanvasImageSource,
  crop: { x: number; y: number; width: number; height: number },
  maxWidth: number,
): Promise<Blob> {
  const scale = Math.min(1, maxWidth / crop.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(crop.width * scale);
  canvas.height = Math.round(crop.height * scale);
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    source,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not take the photo. Try again."))),
      "image/jpeg",
      0.95,
    ),
  );
}

/** The guide area of the current video frame. */
export function grab(video: HTMLVideoElement, zoom: number, maxWidth = 2048) {
  const region = guideRegion(
    { width: video.videoWidth, height: video.videoHeight },
    { width: video.clientWidth, height: video.clientHeight },
    zoom,
  );
  return toJpeg(video, region, maxWidth);
}

/** Several frames in quick succession; the backend takes the median. */
export async function captureBurst(video: HTMLVideoElement, zoom: number) {
  const frames: Blob[] = [];
  for (let i = 0; i < FRAMES; i++) {
    if (i > 0) await new Promise((done) => setTimeout(done, FRAME_GAP_MS));
    frames.push(await grab(video, zoom));
  }
  return frames;
}

/**
 * Shrink an uploaded photo so it sends quickly on a phone connection. Drawing it
 * also converts wide-gamut phone colours to sRGB, which the backend assumes.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That file couldn’t be opened as a photo. Use a JPEG, PNG or WebP photo.");
  }
  const { width, height } = bitmap;
  const scale = Math.min(1, 2048 / Math.max(width, height));
  try {
    return await toJpeg(bitmap, { x: 0, y: 0, width, height }, width * scale);
  } finally {
    bitmap.close();
  }
}
