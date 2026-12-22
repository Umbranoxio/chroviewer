import { Result } from 'better-result';
import {
  AudioBufferSource,
  BufferTarget,
  canEncodeAudio,
  CanvasSource,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  VideoSample,
  VideoSampleSource,
  type VideoEncodingConfig,
} from 'mediabunny';

import { HAS_SLOW_CANVAS_FRAMES } from '../../renderer/platform';
import { nextTask } from '../viewer/render-settled';
import { audioBitrate, clipFrameCount, clipSize, fitBytes, fitHeadroom, videoBitrate } from './clip-options';
import { renderClip, type ClipJob } from './render-clip';

const audioFrameSamples = 1024;
const spareAudioPackets = 16;
const storedClipLifetimeMs = 60 * 60 * 1000;
const readbacksInFlight = 3;

export async function exportMp4(job: ClipJob, audio: AudioBuffer | null) {
  const bitrate = videoBitrate(job.options, job.seconds);
  const file = await encodeMp4(job, audio, bitrate);
  if (job.options.mp4.quality !== 'fit' || file.size <= fitBytes) return file;
  return encodeMp4(job, audio, Math.floor(bitrate * (fitBytes / file.size) * fitHeadroom));
}

async function encodeMp4(job: ClipJob, audio: AudioBuffer | null, bitrate: number) {
  const { options, seconds } = job;
  const { frameRate } = options.mp4;
  const size = clipSize(options);
  const quality = new Quality({ bitrate });
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'av1', 'vp9'], { ...size, quality });
  if (codec === null) throw new Error('this browser has no video encoder for that size');

  const storage = await openStorage();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'reserve' }), target: storage.target });
  const video = HAS_SLOW_CANVAS_FRAMES
    ? openReadbackSource(job, size, { codec, quality })
    : openCanvasSource(job, { codec, quality });
  output.addVideoTrack(video.source, {
    frameRate,
    maximumPacketCount: clipFrameCount(options, seconds),
  });
  const sound = audio === null ? null : await openAudio(output, audio);

  try {
    await output.start();
    await Promise.all([
      renderClip(job, size, (index) => video.add(index / frameRate, 1 / frameRate)).then(video.finish),
      sound?.write(),
    ]);
    await output.finalize();
  } finally {
    video.dispose();
    if (output.state !== 'finalized') await output.cancel();
  }
  return storage.read();
}

function openCanvasSource({ canvas }: ClipJob, config: VideoEncodingConfig) {
  const source = new CanvasSource(canvas, config);
  return {
    source,
    add: (timestamp: number, duration: number) => source.add(timestamp, duration),
    finish: () => undefined,
    dispose: () => undefined,
  };
}

function openReadbackSource(
  { viewer }: ClipJob,
  { width, height }: { width: number; height: number },
  config: VideoEncodingConfig,
) {
  const source = new VideoSampleSource(config);
  const readback = viewer.lifecycle.openReadback(width, height);
  const pending: (() => Promise<void>)[] = [];
  return {
    source,
    add: async (timestamp: number, duration: number) => {
      const collect = readback.read(nextTask);
      pending.push(async () => {
        const sample = new VideoSample(await collect(), {
          format: 'I420',
          codedWidth: width,
          codedHeight: height,
          timestamp,
          duration,
          colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
        });
        await source.add(sample);
        sample.close();
      });
      if (pending.length >= readbacksInFlight) await pending.shift()?.();
    },
    finish: async () => {
      for (const write of pending.splice(0)) await write();
    },
    dispose: () => {
      readback.dispose();
    },
  };
}

async function openAudio(output: Output, audio: AudioBuffer) {
  const quality = new Quality({ bitrate: audioBitrate });
  const { numberOfChannels, sampleRate } = audio;
  if (!(await canEncodeAudio('aac', { numberOfChannels, sampleRate, quality }))) {
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
    registerAacEncoder();
  }
  const source = new AudioBufferSource({ codec: 'aac', quality });
  output.addAudioTrack(source, {
    maximumPacketCount: Math.ceil(audio.length / audioFrameSamples) + spareAudioPackets,
  });
  return {
    write: async () => {
      await source.add(audio);
      source.close();
    },
  };
}

async function openStorage() {
  const stored = await Result.tryPromise(async () => {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle('clips', { create: true });
    await removeExpiredClips(directory);
    const handle = await directory.getFileHandle(`${crypto.randomUUID()}.mp4`, { create: true });
    return { handle, writable: await handle.createWritable() };
  });
  if (stored.isOk()) {
    const { handle, writable } = stored.value;
    return {
      target: new StreamTarget(writable, { chunked: true }),
      read: (): Promise<Blob> => handle.getFile(),
    };
  }
  const target = new BufferTarget();
  return { target, read: () => Promise.resolve(new Blob([target.buffer ?? new ArrayBuffer()])) };
}

async function removeExpiredClips(directory: FileSystemDirectoryHandle) {
  for await (const [name, handle] of directory.entries()) {
    if (handle.kind !== 'file') continue;
    const file = await handle.getFile();
    if (Date.now() - file.lastModified > storedClipLifetimeMs) await directory.removeEntry(name);
  }
}
