import { secondsToSongBpmTime } from '../../core/beatmap/bpm';
import { clipFrameCount, clipSize, gifQualitySettings } from './clip-options';
import type { GifJob } from './gif-worker';
import { renderClip, type ClipJob, type ClipSource } from './render-clip';

const gifTrailer = Uint8Array.of(0x3b);
const chunkFrames = 10;
const maximumWorkers = 6;
const supersampling = 2;
const maximumRenderSide = 2560;
const probePositions = [0.1, 0.5, 0.9];
const probeFrames = 3;

export async function exportGif(job: ClipJob) {
  const { options, seconds } = job;
  const { width, height } = clipSize(options);
  const total = clipFrameCount(options, seconds);
  const scale = Math.min(supersampling, maximumRenderSide / Math.max(width, height));
  const encoder = createGifEncoder(job, maximumWorkers);
  const chunks: Promise<Uint8Array<ArrayBuffer>>[] = [];
  let previous: ImageBitmap | null = null;
  let frames: ImageBitmap[] = [];

  try {
    await renderClip(job, { width: Math.round(width * scale), height: Math.round(height * scale) }, (index) => {
      frames.push(encoder.snapshot());
      const last = index + 1 === total;
      if (frames.length < chunkFrames && !last) return undefined;
      const first = index + 1 - frames.length;
      const delays = frames.map((_, offset) => frameDelay(first + offset, options.gif.frameRate));
      chunks.push(encoder.encode(previous, frames, delays));
      frames = [];
      previous = last ? null : encoder.snapshot();
      return encoder.ready();
    });
    return new Blob([...(await Promise.all(chunks)), gifTrailer], { type: 'image/gif' });
  } finally {
    encoder.dispose();
  }
}

export async function estimateGifBytes(source: ClipSource, songBpm: number) {
  const { clock, options, seconds, signal, viewer, window } = source;
  const step = clock.getRate() / options.gif.frameRate;
  const encoder = createGifEncoder(source, 1);
  let bytes = 0;
  try {
    for (const position of probePositions) {
      signal.throwIfAborted();
      const start = window.start + (window.end - window.start) * position;
      const [previous = null, ...frames] = Array.from({ length: probeFrames }, (_, index) => {
        viewer.lifecycle.renderNow(secondsToSongBpmTime(start + index * step, songBpm));
        return encoder.snapshot();
      });
      viewer.lifecycle.renderNow();
      const chunk = await encoder.encode(previous, frames, []);
      bytes += chunk.byteLength / frames.length;
    }
  } finally {
    encoder.dispose();
  }
  return (bytes / probePositions.length) * clipFrameCount(options, seconds);
}

function frameDelay(index: number, frameRate: number) {
  return (Math.round(((index + 1) * 100) / frameRate) - Math.round((index * 100) / frameRate)) * 10;
}

function drawGifText(
  context: OffscreenCanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
  fontSize: number,
) {
  context.fillStyle = 'white';
  context.font = `700 ${fontSize}pt Oswald`;
  const textWidth = context.measureText(text).width;
  context.strokeStyle = 'black';
  context.lineWidth = 5;
  context.strokeText(text, width / 2 - textWidth / 2, height - 20);
  context.fillText(text, width / 2 - textWidth / 2, height - 20);
}

function createGifEncoder({ canvas, options }: ClipSource, limit: number) {
  const { width, height } = clipSize(options);
  const quality = gifQualitySettings[options.gif.quality];
  const surface = new OffscreenCanvas(width, height);
  const context = surface.getContext('2d', { alpha: false });
  if (context === null) throw new Error('2d canvas is unavailable');
  context.imageSmoothingQuality = 'high';
  const concurrency = Math.min(Math.max(navigator.hardwareConcurrency - 2, 1), limit);
  const workers: Worker[] = [];
  const idle: Worker[] = [];
  const running = new Set<Promise<unknown>>();

  function openWorker() {
    const worker = new Worker(new URL('./gif-worker.ts', import.meta.url), { type: 'module' });
    workers.push(worker);
    return worker;
  }

  return {
    snapshot: () => {
      context.drawImage(canvas, 0, 0, width, height);
      drawGifText(context, 'PPV3', width, height, 28);
      return surface.transferToImageBitmap();
    },
    encode: (previous: ImageBitmap | null, frames: ImageBitmap[], delays: number[]) => {
      const worker = idle.pop() ?? openWorker();
      const result = new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
        worker.onmessage = (event: MessageEvent<Uint8Array<ArrayBuffer>>) => {
          resolve(event.data);
        };
        worker.onerror = (event) => {
          reject(new Error(event.message || 'gif worker failed'));
        };
        const job: GifJob = { width, height, previous, frames, delays, quality };
        worker.postMessage(job, previous === null ? frames : [previous, ...frames]);
      });
      const settle = () => {
        running.delete(result);
        idle.push(worker);
      };
      running.add(result);
      result.then(settle, settle);
      return result;
    },
    ready: async () => {
      while (running.size >= concurrency) await Promise.race(running);
    },
    dispose: () => {
      for (const worker of workers) worker.terminate();
    },
  };
}
