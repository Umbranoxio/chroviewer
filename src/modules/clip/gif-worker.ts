import { applyPalette, GIFEncoder, quantize } from 'gifenc';

export interface GifJob {
  width: number;
  height: number;
  previous: ImageBitmap | null;
  frames: ImageBitmap[];
  delays: number[];
  quality: { colors: number; tolerance: number };
}

const canvas = new OffscreenCanvas(1, 1);

self.onmessage = ({ data }: MessageEvent<GifJob>) => {
  const bytes = encode(data);
  self.postMessage(bytes, { transfer: [bytes.buffer] });
};

function encode({ width, height, previous, frames, delays, quality }: GifJob) {
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) throw new Error('2d canvas is unavailable');
  const read = (bitmap: ImageBitmap) => {
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return new Uint32Array(context.getImageData(0, 0, width, height).data.buffer);
  };

  const encoder = GIFEncoder({ auto: false });
  if (previous === null) encoder.writeHeader();
  const shown = previous === null ? new Uint32Array(width * height) : read(previous);

  frames.forEach((bitmap, index) => {
    const frame = read(bitmap);
    const first = previous === null && index === 0;
    const unchanged = new Uint8Array(frame.length);
    const changedColors = new Uint32Array(frame.length);
    let changedCount = 0;
    for (let pixel = 0; pixel < frame.length; pixel++) {
      const color = frame[pixel] ?? 0;
      if (!first && isClose(color, shown[pixel] ?? 0, quality.tolerance)) {
        unchanged[pixel] = 1;
        continue;
      }
      shown[pixel] = color;
      changedColors[changedCount++] = color;
    }

    const changedBytes = new Uint8Array(changedColors.buffer, 0, Math.max(changedCount, 1) * 4);
    const palette = quantize(changedBytes, quality.colors, { format: 'rgb565' });
    const indexes = applyPalette(new Uint8Array(frame.buffer), palette, 'rgb565');
    const transparentIndex = palette.push([0, 0, 0]) - 1;
    for (let pixel = 0; pixel < indexes.length; pixel++) {
      if (unchanged[pixel] === 1) indexes[pixel] = transparentIndex;
    }
    encoder.writeFrame(indexes, width, height, {
      palette,
      first,
      transparent: true,
      transparentIndex,
      dispose: 1,
      delay: delays[index],
    });
  });
  return encoder.bytes();
}

function isClose(left: number, right: number, tolerance: number) {
  return (
    Math.abs((left & 255) - (right & 255)) <= tolerance &&
    Math.abs(((left >>> 8) & 255) - ((right >>> 8) & 255)) <= tolerance &&
    Math.abs(((left >>> 16) & 255) - ((right >>> 16) & 255)) <= tolerance
  );
}
