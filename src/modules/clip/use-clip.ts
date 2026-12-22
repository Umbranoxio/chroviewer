import { useEffect, useRef, useState, type RefObject } from 'react';

import { Result } from 'better-result';

import { loopWindow, type LoopWindow } from '../../core/clock/song-clock';
import type { ViewerSettings } from '../../core/viewer-settings';
import type { SongTransport } from '../viewer/use-song-transport';
import type { ViewerHandle } from '../viewer/use-viewer-renderer';
import { snapToBeat } from '../viewer/viewer-timeline';
import {
  canFit,
  estimateMp4Bytes,
  loadClipOptions,
  resolveClipOptions,
  saveClipOptions,
  type ClipOptions,
} from './clip-options';
import type { ClipSource } from './render-clip';

const minimumClipSeconds = 0.5;
const defaultClipSeconds = 15;
const defaultLeadSeconds = 10;
const estimateDelayMs = 350;
const outPreviewSeconds = 2;

type ClipPhase =
  | { kind: 'edit' }
  | { kind: 'export'; progress: number; secondsLeft: number | null }
  | { kind: 'done'; file: File; url: string };

interface UseClipInput {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  fileName: string;
  settings: ViewerSettings;
  songBpm: number;
  transport: SongTransport;
  viewerRef: RefObject<ViewerHandle | null>;
  onError: () => void;
}

export function useClip({ canvasRef, fileName, settings, songBpm, transport, viewerRef, onError }: UseClipInput) {
  const [open, setOpen] = useState(false);
  const [options, setOptionsState] = useState(loadClipOptions);
  const [phase, setPhase] = useState<ClipPhase>({ kind: 'edit' });
  const [gifBytes, setGifBytes] = useState<number | null>(null);
  const keepLoopRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef<Promise<unknown>>(Promise.resolve());
  const partRef = useRef<LoopWindow | null>(null);
  const window = open ? transport.loop : null;
  const active = window !== null;
  if (open && transport.loop === null) setOpen(false);
  const rate = transport.playbackRate;
  const seconds = window === null ? 0 : (window.end - window.start) / rate;
  const canExportMp4 = 'VideoEncoder' in globalThis;
  const effective = resolveClipOptions(options, seconds, canExportMp4);
  const wholeSong = window !== null && window.start === 0 && window.end >= transport.duration;
  const editing = active && phase.kind === 'edit';
  const estimatingGif = editing && (effective.format === 'gif' || effective.format === 'meme');
  const url = phase.kind === 'done' ? phase.url : null;

  useEffect(() => {
    if (url === null) return;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [url]);

  useEffect(() => {
    if (!active) return;
    return () => {
      abortRef.current?.abort();
    };
  }, [active]);

  const exporting = active && phase.kind === 'export';
  useEffect(() => {
    if (!exporting) return;
    const confirmLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    globalThis.addEventListener('beforeunload', confirmLeave);
    return () => {
      globalThis.removeEventListener('beforeunload', confirmLeave);
    };
  }, [exporting]);

  useEffect(() => {
    if (!estimatingGif || window === null) return;
    const controller = new AbortController();
    const timeout = globalThis.setTimeout(() => {
      const source = clipSource(controller.signal);
      if (source === null) return;
      void Result.tryPromise(async () => {
        const { estimateGifBytes } = await import('./export-gif');
        return estimateGifBytes(source, songBpm);
      }).then((bytes) => {
        if (!controller.signal.aborted) setGifBytes(bytes.unwrapOr(null));
      });
    }, estimateDelayMs);
    return () => {
      globalThis.clearTimeout(timeout);
      controller.abort();
    };
  }, [estimatingGif, options, options.gif, rate, settings, songBpm, window?.end, window?.start]);

  function clipSource(signal: AbortSignal): ClipSource | null {
    const canvas = canvasRef.current;
    const clock = transport.clockRef.current;
    const viewer = viewerRef.current;
    if (canvas === null || clock === null || viewer === null || window === null) return null;
    return { canvas, clock, options: effective, seconds, signal, viewer, window };
  }

  function enter() {
    const clock = transport.clockRef.current;
    if (clock === null) return;
    keepLoopRef.current = transport.loop !== null;
    partRef.current = null;
    if (transport.loop === null) {
      const center = clock.currentTime() - defaultLeadSeconds + defaultClipSeconds / 2;
      const around = loopWindow(center, defaultClipSeconds, clock.duration);
      transport.seek(around.start);
      transport.changeLoop({ start: snap(around.start), end: snap(around.end) });
    }
    setPhase({ kind: 'edit' });
    setGifBytes(null);
    setOpen(true);
    transport.play();
  }

  function exit() {
    setOpen(false);
    setPhase({ kind: 'edit' });
    if (!keepLoopRef.current) transport.changeLoop(null);
  }

  function back() {
    if (phase.kind === 'edit') exit();
    else edit();
  }

  function edit() {
    abortRef.current?.abort();
    setPhase({ kind: 'edit' });
    transport.play();
  }

  function snap(time: number) {
    return snapToBeat(time, songBpm, transport.beatStep, transport.duration);
  }

  function select(next: LoopWindow, playhead: number) {
    transport.seek(Math.min(Math.max(playhead, next.start), Math.max(next.start, next.end - 1 / 60)));
    transport.changeLoop(next);
  }

  function trim(edge: 'start' | 'end', time: number, follow: 'edge' | 'play' = 'play') {
    if (window === null) return;
    const snapped = time >= transport.duration ? transport.duration : snap(time);
    const next =
      edge === 'start'
        ? { start: Math.max(Math.min(snapped, window.end - minimumClipSeconds), 0), end: window.end }
        : {
            start: window.start,
            end: Math.min(Math.max(snapped, window.start + minimumClipSeconds), transport.duration),
          };
    const playhead = edge === 'start' ? next.start : follow === 'edge' ? next.end : next.end - outPreviewSeconds;
    select(next, playhead);
  }

  function move(start: number) {
    if (window === null) return;
    const length = window.end - window.start;
    const from = Math.min(Math.max(snap(start), 0), transport.duration - length);
    select({ start: from, end: from + length }, from);
  }

  function toggleWholeSong() {
    if (window === null) return;
    const part = partRef.current;
    if (!wholeSong) {
      partRef.current = window;
      select({ start: 0, end: transport.duration }, window.start);
    } else if (part !== null) select(part, part.start);
  }

  function seek(time: number) {
    if (window !== null) select(window, time);
  }

  function setOptions(patch: Partial<ClipOptions>) {
    const next = { ...options, ...patch };
    setOptionsState(next);
    saveClipOptions(next);
  }

  async function start() {
    const controller = new AbortController();
    const source = clipSource(controller.signal);
    if (source === null) return;
    abortRef.current = controller;
    transport.pause();
    transport.changeLoop(source.window);
    setPhase({ kind: 'export', progress: 0, secondsLeft: null });
    await runRef.current;
    if (controller.signal.aborted) return;
    const startedAt = performance.now();
    let reportedAt = startedAt;
    const job = {
      ...source,
      onProgress: (done: number, total: number) => {
        const now = performance.now();
        if (controller.signal.aborted || now - reportedAt < 200) return;
        reportedAt = now;
        const elapsed = (now - startedAt) / 1000;
        setPhase({
          kind: 'export',
          progress: done / total,
          secondsLeft: elapsed < 1 ? null : (elapsed / done) * (total - done),
        });
      },
    };
    const run = Result.tryPromise(async () => {
      if (effective.format === 'gif' || effective.format === 'meme') {
        const { exportGif } = await import('./export-gif');
        return exportGif(job);
      }
      const audio = await transport.renderAudio(source.window, effective.sounds);
      const { exportMp4 } = await import('./export-mp4');
      return exportMp4(job, audio);
    });
    runRef.current = run;
    const exported = await run;
    if (controller.signal.aborted) return;
    if (exported.isErr()) {
      console.warn('Clip export failed', exported.error.cause);
      onError();
      setPhase({ kind: 'edit' });
      return;
    }
    const fileFormat = effective.format === 'meme' ? 'gif' : effective.format;
    const type = effective.format === 'gif' || effective.format == 'meme' ? 'image/gif' : 'video/mp4';
    const file = new File([exported.value], `${fileName}.${fileFormat}`, { type });
    setPhase({ kind: 'done', file, url: URL.createObjectURL(file) });
  }

  return {
    active,
    back,
    canExportMp4,
    bytes: effective.format === 'gif' || effective.format == 'meme' ? gifBytes : estimateMp4Bytes(effective, seconds),
    edit,
    editing,
    exporting,
    enter,
    exit,
    fits: canFit(seconds),
    move,
    options: effective,
    phase,
    seconds,
    seek,
    toggleWholeSong,
    setOptions,
    start,
    trim,
    wholeSong,
    window,
  };
}

export type Clip = ReturnType<typeof useClip>;
