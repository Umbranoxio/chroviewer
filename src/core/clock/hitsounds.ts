import { Result } from 'better-result';

import { songBpmTimeToSeconds } from '../beatmap/bpm';
import type { ReplayNoteEventType } from '../replay/types';

export interface HitsoundEvent {
  time: number;
  good: boolean;
}

interface HitsoundNote {
  beat: number;
  interactable?: boolean;
  replayEndTime?: number;
  replayEventType?: ReplayNoteEventType;
}

export function buildHitsoundEvents(notes: HitsoundNote[], songBpm: number) {
  const events = notes
    .flatMap((note): HitsoundEvent[] => {
      if (note.interactable === false) return [];
      if (note.replayEventType === 0 || note.replayEventType === 3 || note.replayEventType === 4) return [];
      if (note.replayEventType === 2) {
        return [{ time: note.replayEndTime ?? songBpmTimeToSeconds(note.beat, songBpm), good: false }];
      }
      return [{ time: songBpmTimeToSeconds(note.beat, songBpm), good: true }];
    })
    .sort((left, right) => left.time - right.time);
  const collapsed: HitsoundEvent[] = [];
  for (const event of events) {
    const previous = collapsed.at(-1);
    if (previous !== undefined && Math.abs(previous.time - event.time) <= 1e-6) {
      previous.good &&= event.good;
    } else {
      collapsed.push(event);
    }
  }
  return collapsed;
}

export function firstHitsoundAfter(events: HitsoundEvent[], time: number) {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((events[middle]?.time ?? Infinity) <= time) low = middle + 1;
    else high = middle;
  }
  return low;
}

const SILENCE_THRESHOLD = 0.001;

type HitsoundAudioState =
  | { kind: 'idle' }
  | {
      kind: 'active';
      context: AudioContext;
      sounds: Map<AudioScheduledSourceNode, GainNode>;
      goodBuffer: AudioBuffer | null;
      badBuffer: AudioBuffer | null;
    };

export class HitsoundPlayer {
  private state: HitsoundAudioState = { kind: 'idle' };
  private volume = 1;
  private customGoodCutArrayBuffer: ArrayBuffer | null = null;
  private customBadCutArrayBuffer: ArrayBuffer | null = null;
  private bufferGeneration = 0;

  setVolume(volume: number) {
    this.volume = Math.min(Math.max(volume, 0), 1);
  }

  async setBuffers(goodBuffer: ArrayBuffer | null, badBuffer: ArrayBuffer | null) {
    const generation = ++this.bufferGeneration;
    this.customGoodCutArrayBuffer = goodBuffer;
    this.customBadCutArrayBuffer = badBuffer;
    if (this.state.kind !== 'active') return Result.ok(undefined);

    const { context } = this.state;
    this.state.goodBuffer = null;
    this.state.badBuffer = null;

    const [goodDecoded, badDecoded] = await Promise.all([
      goodBuffer === null ? Result.ok(null) : decodeHitsoundBuffer(context, goodBuffer),
      badBuffer === null ? Result.ok(null) : decodeHitsoundBuffer(context, badBuffer),
    ]);
    if (generation !== this.bufferGeneration || this.state.kind !== 'active' || this.state.context !== context) {
      return Result.ok(undefined);
    }

    if (goodDecoded.isOk()) this.state.goodBuffer = goodDecoded.value;
    if (badDecoded.isOk()) this.state.badBuffer = badDecoded.value;
    if (goodDecoded.isErr()) return Result.err(goodDecoded.error);
    if (badDecoded.isErr()) return Result.err(badDecoded.error);
    return Result.ok(undefined);
  }

  resume() {
    if (this.state.kind === 'idle') {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      const created = Result.try(() => new AudioContext());
      if (created.isErr()) {
        console.warn('Hitsound audio could not start', created.error);
        return;
      }
      this.state = {
        kind: 'active',
        context: created.value,
        sounds: new Map(),
        goodBuffer: null,
        badBuffer: null,
      };
      void this.setBuffers(this.customGoodCutArrayBuffer, this.customBadCutArrayBuffer).then((result) => {
        if (result.isErr()) console.warn(result.error);
      });
    }
    const { context } = this.state;
    void Result.tryPromise(() => context.resume()).then((result) => {
      if (result.isErr()) console.warn('Hitsound audio could not resume', result.error);
    });
  }

  suspend() {
    if (this.state.kind !== 'active') return;
    const { context } = this.state;
    this.stop();
    void Result.tryPromise(() => context.suspend());
  }

  running() {
    return this.state.kind === 'active' && this.state.context.state === 'running';
  }

  play(good: boolean, delay = 0) {
    if (this.state.kind !== 'active' || this.volume === 0) return;

    const { context, sounds, goodBuffer, badBuffer } = this.state;
    const buffer = good ? goodBuffer : badBuffer;
    const start = context.currentTime + Math.max(delay, 0);
    const gain = context.createGain();
    gain.gain.setValueAtTime((good ? 1 : 0.67) * this.volume, start);

    let source: AudioScheduledSourceNode;
    let stopAt: number | undefined;
    if (buffer !== null) {
      const bufferSource = context.createBufferSource();
      bufferSource.buffer = buffer;
      source = bufferSource;
    } else {
      const oscillator = context.createOscillator();
      oscillator.type = good ? 'sine' : 'square';
      oscillator.frequency.setValueAtTime(good ? 880 : 180, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + (good ? 0.035 : 0.07));
      source = oscillator;
      stopAt = start + (good ? 0.04 : 0.075);
    }

    sounds.set(source, gain);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      sounds.delete(source);
    };
    source.connect(gain);
    gain.connect(context.destination);
    source.start(start);
    if (stopAt !== undefined) source.stop(stopAt);
  }

  stop() {
    if (this.state.kind !== 'active') return;
    for (const [source, gain] of this.state.sounds) {
      source.onended = null;
      Result.try(() => source.stop());
      source.disconnect();
      gain.disconnect();
    }
    this.state.sounds.clear();
  }

  dispose() {
    this.bufferGeneration++;
    if (this.state.kind !== 'active') return;
    const { context } = this.state;
    this.stop();
    this.state = { kind: 'idle' };
    void Result.tryPromise(() => context.close()).then((result) => {
      if (result.isErr()) console.warn('Hitsound audio could not close', result.error);
    });
  }
}

function decodeHitsoundBuffer(context: AudioContext, arrayBuffer: ArrayBuffer) {
  return Result.tryPromise({
    try: async () => {
      const decoded = await context.decodeAudioData(arrayBuffer.slice(0));
      return trimLeadingSilence(decoded, context);
    },
    catch: (cause) => new Error('Hitsound audio could not be decoded', { cause }),
  });
}

function trimLeadingSilence(buffer: AudioBuffer, context: AudioContext): AudioBuffer {
  const { numberOfChannels, sampleRate, length } = buffer;
  let startSample = 0;
  outer: for (let i = 0; i < length; i++) {
    for (let c = 0; c < numberOfChannels; c++) {
      if (Math.abs(buffer.getChannelData(c)[i] ?? 0) > SILENCE_THRESHOLD) {
        startSample = i;
        break outer;
      }
    }
  }
  if (startSample === 0) return buffer;
  const trimmedLength = length - startSample;
  const trimmed = context.createBuffer(numberOfChannels, trimmedLength, sampleRate);
  for (let c = 0; c < numberOfChannels; c++) {
    trimmed.copyToChannel(buffer.getChannelData(c).subarray(startSample), c);
  }
  return trimmed;
}
