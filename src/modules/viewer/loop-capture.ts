import { useEffect, useRef, type RefObject } from 'react';

import * as z from 'zod/mini';

import type { SongClock } from '../../core/clock/song-clock';
import type { CutSlice } from '../../core/replay/cut-slice';
import type { ReplayNoteEvent } from '../../core/replay/types';
import { env } from '../../env';
import { cutMarkerArrow, drawCutSlice, isCutMarkerVisible, isCutSliceVisible } from './components/cut-marker';
import type { ViewerHandle } from './use-viewer-renderer';
import { loopbackHostnames } from './viewer-search';

const maxLongSide = 960;
const maxFps = 30;
const maxFrames = 300;
const textSyncWaits = 200;

function nextTask() {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

const captureRequestSchema = z.object({
  type: z.literal('chroviewer:capture-loop'),
  id: z.union([z.string().check(z.maxLength(128)), z.number()]),
  width: z.number().check(z.positive()),
  height: z.number().check(z.positive()),
  fps: z.number().check(z.positive()),
});

type CaptureRequest = z.infer<typeof captureRequestSchema>;

type CaptureReply =
  | { type: 'chroviewer:capture-progress'; id: CaptureRequest['id']; done: number; total: number }
  | {
      type: 'chroviewer:capture-result';
      id: CaptureRequest['id'];
      width: number;
      height: number;
      delayMs: number;
      frames: ImageBitmap[];
    }
  | { type: 'chroviewer:capture-error'; id: CaptureRequest['id']; message: string };

function isAllowedOrigin(origin: string) {
  if (env.VITE_CAPTURE_PARENT_ORIGINS.includes(origin)) return true;
  if (!URL.canParse(origin)) return false;
  const { protocol, hostname } = new URL(origin);
  if (loopbackHostnames.has(hostname)) return protocol === 'http:' || protocol === 'https:';
  return protocol === 'https:' && (hostname === 'scoresaber.com' || hostname.endsWith('.scoresaber.com'));
}

interface MarkerLayout {
  arrowX: number;
  arrowY: number;
  arrowSize: number;
  emojiX: number;
  emojiY: number;
  emojiSize: number;
}

function measureMarker(marker: HTMLDivElement | null): MarkerLayout | null {
  if (marker === null) return null;
  const arrow = marker.querySelector('svg');
  const emoji = marker.querySelector('span');
  if (arrow === null || emoji === null) return null;
  const origin = marker.getBoundingClientRect();
  const arrowRect = arrow.getBoundingClientRect();
  const emojiRect = emoji.getBoundingClientRect();
  return {
    arrowX: arrowRect.left - origin.left,
    arrowY: arrowRect.top - origin.top,
    arrowSize: arrowRect.width,
    emojiX: emojiRect.left - origin.left,
    emojiY: emojiRect.top - origin.top,
    emojiSize: Number.parseFloat(getComputedStyle(emoji).fontSize),
  };
}

function renderInto(viewer: ViewerHandle, canvas: HTMLCanvasElement, context: OffscreenCanvasRenderingContext2D) {
  if (!viewer.lifecycle.renderNow()) return false;
  context.drawImage(canvas, 0, 0, context.canvas.width, context.canvas.height);
  return true;
}

function drawMarker(
  context: OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  layout: MarkerLayout,
) {
  context.save();
  context.shadowColor = cutMarkerArrow.shadow;
  context.shadowBlur = 2 * scale;
  context.translate(x + layout.arrowX * scale, y + layout.arrowY * scale);
  context.scale(
    (layout.arrowSize * scale) / cutMarkerArrow.viewBox,
    (layout.arrowSize * scale) / cutMarkerArrow.viewBox,
  );
  context.strokeStyle = context.fillStyle = cutMarkerArrow.color;
  context.lineWidth = cutMarkerArrow.strokeWidth;
  context.lineCap = 'round';
  context.stroke(new Path2D(cutMarkerArrow.shaft));
  context.fill(new Path2D(cutMarkerArrow.head));
  context.restore();
  context.font = `${layout.emojiSize * scale}px sans-serif`;
  context.textBaseline = 'top';
  context.fillText(cutMarkerArrow.emoji, x + layout.emojiX * scale, y + layout.emojiY * scale);
}

interface LoopCaptureOptions {
  enabled: boolean;
  looping: boolean;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  clockRef: RefObject<SongClock | null>;
  viewerRef: RefObject<ViewerHandle | null>;
  markerRef: RefObject<HTMLDivElement | null>;
  cut: ReplayNoteEvent | undefined;
  reach: number;
  slice: CutSlice | null;
}

export function useLoopCapture({
  enabled,
  looping,
  canvasRef,
  clockRef,
  viewerRef,
  markerRef,
  cut,
  reach,
  slice,
}: LoopCaptureOptions) {
  const capturingRef = useRef(false);

  useEffect(() => {
    if (enabled && looping) window.parent.postMessage({ type: 'chroviewer:ready' }, '*');
  }, [enabled, looping]);

  useEffect(() => {
    if (!enabled) return;

    async function capture(request: CaptureRequest, reply: (message: CaptureReply, transfer?: Transferable[]) => void) {
      const fail = (message: string) => {
        reply({ type: 'chroviewer:capture-error', id: request.id, message });
      };
      const clock = clockRef.current;
      const viewer = viewerRef.current;
      const canvas = canvasRef.current;
      const loop = clock?.getLoop() ?? null;
      if (clock === null || viewer === null || canvas === null || loop === null) return fail('loop is not playing');
      if (capturingRef.current) return fail('a capture is already running');

      const fps = Math.min(request.fps, maxFps);
      const rate = clock.getRate();
      const total = Math.round(((loop.end - loop.start) / rate) * fps);
      if (total < 1 || total > maxFrames) return fail(`capture would need ${total} frames, the limit is ${maxFrames}`);
      const box = Math.min(1, maxLongSide / Math.max(request.width, request.height));
      const scale = Math.min((request.width * box) / canvas.clientWidth, (request.height * box) / canvas.clientHeight);
      const width = Math.max(1, Math.round(canvas.clientWidth * scale));
      const height = Math.max(1, Math.round(canvas.clientHeight * scale));
      const output = new OffscreenCanvas(width, height);
      const context = output.getContext('2d');
      if (context === null) return fail('2d canvas is unavailable');
      const layout = measureMarker(markerRef.current);

      capturingRef.current = true;
      const resumeTime = clock.currentTime();
      const wasPlaying = clock.isPlaying();
      clock.pause();
      const frames: ImageBitmap[] = [];
      let rendered = true;
      for (let index = 0; index < total && rendered; index++) {
        const time = loop.start + (index * rate) / fps;
        clock.seek(time);
        rendered = viewer.lifecycle.renderNow();
        for (let wait = 0; rendered && viewer.view.textSyncing && wait < textSyncWaits; wait++) {
          await nextTask();
        }
        rendered &&= renderInto(viewer, canvas, context);
        if (slice !== null && isCutSliceVisible(time, slice)) {
          drawCutSlice(context, viewer.view, slice, width, height, scale);
        }
        if (layout !== null && cut !== undefined && isCutMarkerVisible(time, cut, reach)) {
          const position = viewer.view.projectReplayPoint(cut.cutPoint);
          if (position !== null) drawMarker(context, position.x * width, position.y * height, scale, layout);
        }
        frames.push(output.transferToImageBitmap());
        reply({ type: 'chroviewer:capture-progress', id: request.id, done: index + 1, total });
        await nextTask();
      }
      clock.seek(resumeTime);
      if (wasPlaying) clock.play();
      capturingRef.current = false;

      if (!rendered) {
        for (const frame of frames) frame.close();
        return fail('renderer is unavailable');
      }
      reply(
        { type: 'chroviewer:capture-result', id: request.id, width, height, delayMs: Math.round(1000 / fps), frames },
        frames,
      );
    }

    function handleMessage(event: MessageEvent) {
      if (event.source !== window.parent || !isAllowedOrigin(event.origin)) return;
      const request = captureRequestSchema.safeParse(event.data);
      if (!request.success) return;
      const parent = window.parent;
      void capture(request.data, (message, transfer = []) => {
        parent.postMessage(message, { targetOrigin: event.origin, transfer });
      });
    }

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, [canvasRef, clockRef, cut, enabled, markerRef, reach, slice, viewerRef]);
}
