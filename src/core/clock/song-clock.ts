import { Result } from 'better-result';

import { secondsToSongBpmTime } from '../beatmap/bpm';
import {
  createTransport,
  songTimeAt,
  transportPause,
  transportPlay,
  transportSeek,
  transportSetRate,
} from './transport';

export interface LoopWindow {
  start: number;
  end: number;
}

export function loopWindow(center: number, length: number, duration: number): LoopWindow {
  const start = Math.min(Math.max(center - length / 2, 0), Math.max(duration - length, 0));
  return { start, end: Math.min(start + length, duration) };
}

export interface SongClock {
  duration: number;
  audio: AudioBuffer | null;
  audioBlocked(): boolean;
  isPlaying(): boolean;
  getRate(): number;
  currentTime(): number;
  currentBeat(): number;
  play(): void;
  pause(): void;
  seek(songTime: number): void;
  setRate(rate: number): void;
  setVolume(volume: number): void;
  setAudioOffset(offset: number): void;
  setLoop(loop: LoopWindow | null): void;
  getLoop(): LoopWindow | null;
  unlockAudio(): Promise<boolean>;
  dispose(): void;
}

export interface ClockDriver {
  audio?: AudioBuffer;
  now(): number;
  start?(songTime: number, rate: number, audioOffset: number): void;
  stop?(): void;
  setRate?(rate: number): void;
  setVolume?(volume: number): void;
  audioBlocked?(): boolean;
  unlockAudio?(): Promise<boolean>;
  dispose?(): void;
}

export function createClock(duration: number, songBpm: number, driver: ClockDriver): SongClock {
  let state = createTransport();
  let audioOffset = 0;
  let loop: LoopWindow | null = null;

  const clamp = (songTime: number) => Math.min(Math.max(songTime, 0), duration);

  function restartDriver(songTime: number) {
    driver.start?.(songTime, state.rate, audioOffset);
  }

  function syncEnd() {
    if (!state.playing) return;
    const now = driver.now();
    const songTime = songTimeAt(state, now);
    if (loop !== null && songTime >= loop.end) {
      const wrapped = loop.start + ((songTime - loop.start) % (loop.end - loop.start));
      state = transportSeek(state, now, wrapped);
      restartDriver(wrapped);
    } else if (songTime >= duration) {
      state = transportSeek(transportPause(state, now), now, duration);
      driver.stop?.();
    }
  }

  function currentTime() {
    syncEnd();
    return clamp(songTimeAt(state, driver.now()));
  }

  return {
    duration,
    audio: driver.audio ?? null,
    audioBlocked: () => driver.audioBlocked?.() ?? false,
    isPlaying: () => {
      syncEnd();
      return state.playing;
    },
    getRate: () => state.rate,
    currentTime,
    currentBeat: () => secondsToSongBpmTime(currentTime(), songBpm),
    play: () => {
      syncEnd();
      if (state.playing) return;
      const next = transportPlay(state, driver.now());
      state = next;
      if (next.playing) driver.start?.(next.anchorSongTime, next.rate, audioOffset);
    },
    pause: () => {
      if (!state.playing) return;
      state = transportPause(state, driver.now());
      driver.stop?.();
    },
    seek: (songTime: number) => {
      const target = clamp(songTime);
      state = transportSeek(state, driver.now(), target);
      if (state.playing) restartDriver(target);
    },
    setRate: (rate: number) => {
      const next = transportSetRate(state, driver.now(), rate);
      state = next;
      if (!next.playing) return;
      if (audioOffset === 0) driver.setRate?.(rate);
      else restartDriver(next.anchorSongTime);
    },
    setVolume: (volume: number) => {
      driver.setVolume?.(Math.min(Math.max(volume, 0), 1));
    },
    setAudioOffset: (offset: number) => {
      if (offset === audioOffset) return;
      audioOffset = offset;
      if (state.playing) restartDriver(clamp(songTimeAt(state, driver.now())));
    },
    setLoop: (next) => {
      loop = next !== null && next.end > next.start ? next : null;
    },
    getLoop: () => loop,
    unlockAudio: async () => {
      const wasBlocked = driver.audioBlocked?.() ?? false;
      const unlocked = (await driver.unlockAudio?.()) ?? true;
      if (wasBlocked && unlocked && state.playing) restartDriver(clamp(songTimeAt(state, driver.now())));
      return unlocked;
    },
    dispose: () => {
      if (state.playing) state = transportPause(state, driver.now());
      driver.stop?.();
      driver.dispose?.();
    },
  };
}

export function createSilentClock(
  duration: number,
  songBpm: number,
  now: () => number = () => performance.now() / 1000,
): SongClock {
  return createClock(duration, songBpm, { now });
}

export function prepareSongAudio(data: ArrayBuffer) {
  const sampleRate = vorbisSampleRate(data);
  if (sampleRate === undefined || globalThis.OfflineAudioContext === undefined) return data;
  const context = new OfflineAudioContext(2, 1, sampleRate);
  return { sampleRate, decoded: decodeAudio(context, data) };
}

export type SongAudio = ReturnType<typeof prepareSongAudio>;

let sharedContext: AudioContext | null = null;
let unlockedContext: AudioContext | null = null;

export function unlockSharedAudio() {
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
  const context = (sharedContext ??= new AudioContext());
  return Result.tryPromise(() => context.resume()).then((resumed) => {
    if (resumed.isOk()) unlockedContext = context;
    return resumed.isOk();
  });
}

type AudioPlaybackState = { kind: 'idle' } | { kind: 'playing'; source: AudioBufferSourceNode } | { kind: 'disposed' };

export async function createAudioClock(audioData: SongAudio, songBpm: number, volume: number) {
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
  const encoded = audioData instanceof ArrayBuffer;
  const shared = unlockedContext;
  const ctx = shared ?? new AudioContext(encoded ? undefined : { sampleRate: audioData.sampleRate });
  const decoded = await (encoded ? decodeAudio(ctx, audioData) : audioData.decoded);
  if (decoded.isErr()) {
    if (shared === null) void ctx.close();
    return decoded;
  }
  const buffer = decoded.value;
  const gain = ctx.createGain();
  gain.gain.value = Math.min(Math.max(volume, 0), 1);
  gain.connect(ctx.destination);
  let playback: AudioPlaybackState = { kind: 'idle' };
  let output: 'locked' | 'live' | 'parked' = 'locked';

  function park() {
    output = 'parked';
    void Result.tryPromise(() => ctx.suspend());
  }

  function stopSource() {
    if (playback.kind !== 'playing') return;
    const active = playback.source;
    playback = { kind: 'idle' };
    active.onended = null;
    Result.try(() => active.stop());
    active.disconnect();
  }

  const driver: ClockDriver = {
    audio: buffer,
    now: () => performance.now() / 1000,
    audioBlocked: () => output !== 'parked' && ctx.state !== 'running',
    start: (songTime, rate, audioOffset) => {
      if (playback.kind === 'disposed') return;
      stopSource();
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      source.connect(gain);
      source.onended = () => {
        source.disconnect();
        if (playback.kind === 'playing' && playback.source === source) playback = { kind: 'idle' };
      };
      playback = { kind: 'playing', source };
      const requestedAt = driver.now();
      const begin = () => {
        output = 'live';
        const audioTime = songTime + (driver.now() - requestedAt) * rate - audioOffset * rate;
        source.start(
          ctx.currentTime + Math.max(-audioTime / rate, 0),
          Math.min(Math.max(audioTime, 0), buffer.duration),
        );
      };
      if (output === 'live' && ctx.state === 'running') {
        begin();
        return;
      }
      void Result.tryPromise(() => ctx.resume()).then((resumed) => {
        if (resumed.isErr() || playback.kind === 'disposed') return;
        if (playback.kind === 'idle') park();
        else if (playback.source === source) begin();
      });
    },
    stop: () => {
      stopSource();
      if (output === 'live') park();
    },
    setRate: (rate) => {
      if (playback.kind === 'playing') playback.source.playbackRate.value = rate;
    },
    setVolume: (nextVolume) => {
      if (playback.kind !== 'disposed') gain.gain.setValueAtTime(nextVolume, ctx.currentTime);
    },
    unlockAudio: async () => {
      if (playback.kind === 'disposed') return false;
      if (output === 'parked') return true;
      await ctx.resume();
      if (ctx.state !== 'running') return false;
      if (playback.kind === 'idle') park();
      return true;
    },
    dispose: () => {
      if (playback.kind === 'disposed') return;
      stopSource();
      playback = { kind: 'disposed' };
      gain.disconnect();
      if (shared === null) void ctx.close();
    },
  };

  if (shared !== null || ctx.state === 'running') park();
  return Result.ok(createClock(buffer.duration, songBpm, driver));
}

async function decodeAudio(ctx: BaseAudioContext, audioData: ArrayBuffer) {
  const native = await Result.tryPromise(() => ctx.decodeAudioData(audioData.slice(0)));
  if (native.isOk() || !isOggAudio(audioData)) return native;
  return decodeOggVorbis(ctx, audioData);
}

function isOggAudio(audioData: ArrayBuffer) {
  const signature = new Uint8Array(audioData, 0, Math.min(audioData.byteLength, 4));
  return signature[0] === 0x4f && signature[1] === 0x67 && signature[2] === 0x67 && signature[3] === 0x53;
}

function vorbisSampleRate(audioData: ArrayBuffer) {
  if (audioData.byteLength < 44 || !isOggAudio(audioData)) return;
  const view = new DataView(audioData);
  if (view.getUint8(26) !== 1 || view.getUint8(27) !== 30 || view.getUint8(28) !== 1) return;
  if (new TextDecoder().decode(new Uint8Array(audioData, 29, 6)) !== 'vorbis') return;
  const rate = view.getUint32(40, true);
  return rate === 44100 || rate === 48000 ? rate : undefined;
}

async function decodeOggVorbis(ctx: BaseAudioContext, audioData: ArrayBuffer) {
  return Result.tryPromise(async () => {
    const { OggVorbisDecoderWebWorker } = await import('@wasm-audio-decoders/ogg-vorbis');
    const decoder = new OggVorbisDecoderWebWorker();
    try {
      await decoder.ready;
      const decoded = await decoder.decodeFile(new Uint8Array(audioData));
      const buffer = ctx.createBuffer(decoded.channelData.length, decoded.samplesDecoded, decoded.sampleRate);
      for (const [channel, channelData] of decoded.channelData.entries()) {
        buffer.getChannelData(channel).set(channelData);
      }
      return buffer;
    } finally {
      await decoder.free();
    }
  });
}
