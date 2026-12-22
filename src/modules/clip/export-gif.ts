import { secondsToSongBpmTime } from '../../core/beatmap/bpm';
import { gifQualitySettings, memePreset } from './clip-options';
import type { GifJob } from './gif-worker';
import { renderClipText } from './meme';
import { renderClip, type ClipJob, type ClipSource } from './render-clip';

const gifTrailer = Uint8Array.of(0x3b);
const chunkFrames = 10;
const maximumWorkers = 6;
const supersampling = 2;
const maximumRenderSide = 2560;
const probePositions = [0.1, 0.5, 0.9];
const probeFrames = 3;

export async function exportGif(job: ClipJob) {
  const { size, frameRate, frameCount } = job.output;
  const { width, height } = size;
  const scale = Math.min(supersampling, maximumRenderSide / Math.max(width, height));
  const encoder = await createGifEncoder(job, maximumWorkers);
  const chunks: Promise<Uint8Array<ArrayBuffer>>[] = [];
  let previous: ImageBitmap | null = null;
  let frames: ImageBitmap[] = [];

  try {
    await renderClip(job, { width: Math.round(width * scale), height: Math.round(height * scale) }, (index) => {
      frames.push(encoder.snapshot());
      const last = index + 1 === frameCount;
      if (frames.length < chunkFrames && !last) return undefined;
      const first = index + 1 - frames.length;
      const delays = frames.map((_, offset) => frameDelay(first + offset, frameRate));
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
  const { clock, output, signal, viewer, window } = source;
  const step = clock.getRate() / output.frameRate;
  const encoder = await createGifEncoder(source, 1);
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
  return (bytes / probePositions.length) * output.frameCount;
}

function frameDelay(index: number, frameRate: number) {
  return (Math.round(((index + 1) * 100) / frameRate) - Math.round((index * 100) / frameRate)) * 10;
}

async function createGifEncoder({ canvas, options, output, signal }: ClipSource, limit: number) {
  const { width, height } = output.size;
  const meme = options.format === 'meme';
  const quality = meme ? memePreset.quality : gifQualitySettings[options.gif.quality];
  const overlay = meme ? await renderClipText(options.texts) : null;
  signal.throwIfAborted();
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
      if (overlay !== null) context.drawImage(overlay, 0, 0);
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
