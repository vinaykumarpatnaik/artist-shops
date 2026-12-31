/** A picture made ready in the browser: small enough to send, and turned the right way up. */
export interface Photo { data: string; url: string; width: number; height: number }

const MOST_PIXELS = 1600, MOST_BYTES = 700_000;

/** Shrinks to fit inside a square, never enlarges. */
export function fit(width: number, height: number, most = MOST_PIXELS) {
  const by = Math.min(1, most / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * by)), height: Math.max(1, Math.round(height * by)) };
}

/** Drawing it again also leaves behind everything a camera hides in a file, such as where it was taken. */
export async function preparePhoto(file: Blob): Promise<Photo> {
  const source = URL.createObjectURL(file), image = new Image();
  try {
    image.src = source;
    await image.decode();
    // A picture full of fine detail may stay too heavy at any quality worth having, so it gets smaller instead.
    for (let most = MOST_PIXELS; most >= 600; most = Math.round(most * 0.8)) {
      const size = fit(image.naturalWidth, image.naturalHeight, most), canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
      canvas.width = size.width; canvas.height = size.height;
      if (!pen) break;
      pen.fillStyle = '#fff'; pen.fillRect(0, 0, size.width, size.height);
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(image, 0, 0, size.width, size.height);
      for (const quality of [0.88, 0.8, 0.7]) {
        const jpeg = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', quality));
        if (jpeg?.type === 'image/jpeg' && jpeg.size > 0 && jpeg.size <= MOST_BYTES) return { ...size, url: URL.createObjectURL(jpeg), data: await base64(jpeg) };
      }
    }
  } catch { /* the same advice covers a file that isn't a picture and one this browser can't read */ }
  finally { URL.revokeObjectURL(source); }
  throw new Error('This picture could not be read. Save it as a JPEG or PNG and choose it again.');
}

async function base64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  // In slices, because a call with 700,000 arguments fails.
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
