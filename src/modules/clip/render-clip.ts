import type { LoopWindow, SongClock } from '../../core/clock/song-clock';
import { nextTask, renderSettled } from '../viewer/render-settled';
import type { ViewerHandle } from '../viewer/use-viewer-renderer';
import { clipFrameCount, type ClipOptions } from './clip-options';

const yieldIntervalMs = 24;

export interface ClipSource {
  canvas: HTMLCanvasElement;
  clock: SongClock;
  options: ClipOptions;
  seconds: number;
  signal: AbortSignal;
  viewer: ViewerHandle;
  window: LoopWindow;
}

export interface ClipJob extends ClipSource {
  onProgress: (done: number, total: number) => void;
}

export async function renderClip(
  { clock, options, seconds, signal, viewer: { lifecycle, view }, window, onProgress }: ClipJob,
  size: { width: number; height: number },
  capture: (index: number) => Promise<void> | undefined,
) {
  const rate = clock.getRate();
  const { frameRate } = options[options.format];
  const total = clipFrameCount(options, seconds);
  const startedAt = performance.now();
  let yieldedAt = startedAt;
  if (!lifecycle.beginCapture(size.width, size.height)) throw new Error('renderer is unavailable');
  try {
    for (let index = 0; index < total; index++) {
      signal.throwIfAborted();
      const elapsed = index / frameRate;
      clock.seek(window.start + elapsed * rate);
      const rendered = await renderSettled(view, () => lifecycle.captureAt(startedAt + elapsed * 1000));
      if (!rendered) throw new Error('renderer is unavailable');
      await capture(index);
      onProgress(index + 1, total);
      if (performance.now() - yieldedAt < yieldIntervalMs) continue;
      await nextTask();
      yieldedAt = performance.now();
    }
  } finally {
    lifecycle.endCapture();
    clock.seek(window.start);
  }
}
