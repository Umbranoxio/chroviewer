import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';

import { secondsToSongBpmTime, songBpmTimeToSeconds } from '../../core/beatmap/bpm';
import type { HitsoundEvent } from '../../core/clock/hitsounds';
import {
  createAudioClock,
  createSilentClock,
  loopWindow,
  type LoopWindow,
  type SongClock,
} from '../../core/clock/song-clock';
import type { LightshowMode } from '../../core/lighting/basic-light';
import type { ViewerSettings } from '../../core/viewer-settings';
import { useHitsoundPlayback } from './use-hitsound-playback';

interface LoadSongOptions {
  audioData: ArrayBuffer | null;
  fallbackDuration: number;
  hitsoundEvents: HitsoundEvent[];
  onAudioDecodeError: () => void;
  shouldCommit?: () => boolean;
  songBpm: number;
  volume: number;
}

const defaultLoopBeats = 16;
const mixSampleRate = 48_000;
const mixFadeSeconds = 0.01;

function createTransportTime() {
  let time = 0;
  const listeners = new Set<() => void>();
  return {
    get: () => time,
    set: (next: number) => {
      if (next === time) return;
      time = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type TransportTime = ReturnType<typeof createTransportTime>;

export function useTransportTime(time: TransportTime) {
  return useSyncExternalStore(time.subscribe, time.get, time.get);
}

interface UseSongTransportOptions {
  lightshowModeRef: RefObject<LightshowMode>;
  settings: ViewerSettings;
  settingsRef: RefObject<ViewerSettings>;
}

export function useSongTransport({ lightshowModeRef, settings, settingsRef }: UseSongTransportOptions) {
  const clockRef = useRef<SongClock | null>(null);
  const autoplayRef = useRef(false);
  const heldRef = useRef(false);
  const loadGenerationRef = useRef(0);
  const [duration, setDuration] = useState(0);
  const [time] = useState(createTransportTime);
  const [started, setStarted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [beatStepNumerator, setBeatStepNumerator] = useState(1);
  const [beatStepDenominator, setBeatStepDenominator] = useState(4);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [loop, setLoop] = useState<LoopWindow | null>(null);
  const [looping, setLooping] = useState(false);
  const endedSnapshot = () => duration > 0 && time.get() >= duration && !playing;
  const ended = useSyncExternalStore(time.subscribe, endedSnapshot, endedSnapshot);
  const muted = looping || settings.masterMuted;
  const hitsounds = useHitsoundPlayback({
    audioOffset: settings.audioOffsetMs / 1000,
    clockRef,
    lightshowModeRef,
    settingsRef,
    volume: muted ? 0 : settings.masterVolume * settings.hitsoundVolume,
    hitsoundPreset: settings.hitsoundPreset,
    customGoodHitsound: settings.customGoodHitsound,
    customBadHitsound: settings.customBadHitsound,
  });

  useEffect(() => {
    clockRef.current?.setVolume(muted || settings.songMuted ? 0 : settings.masterVolume * settings.songVolume);
  }, [muted, settings.masterVolume, settings.songMuted, settings.songVolume]);

  useEffect(() => {
    clockRef.current?.setAudioOffset(settings.audioOffsetMs / 1000);
  }, [settings.audioOffsetMs]);

  useEffect(() => {
    let interval: number | null = null;

    function updateTransportState() {
      const clock = clockRef.current;
      if (clock === null) return;
      const currentSettings = settingsRef.current;
      time.set(clock.currentTime());
      setPlaying(heldRef.current || clock.isPlaying());
      setAudioBlocked(
        autoplayRef.current &&
          !currentSettings.masterMuted &&
          !currentSettings.songMuted &&
          currentSettings.masterVolume > 0 &&
          currentSettings.songVolume > 0 &&
          clock.isPlaying() &&
          clock.audioBlocked(),
      );
    }

    function stopPolling() {
      if (interval === null) return;
      window.clearInterval(interval);
      interval = null;
    }

    function startPolling() {
      if (interval !== null || document.hidden) return;
      updateTransportState();
      interval = window.setInterval(updateTransportState, 100);
    }

    function handleVisibilityChange() {
      if (document.hidden) stopPolling();
      else startPolling();
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    startPolling();
    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useEffect(
    () => () => {
      disposeClock();
    },
    [],
  );

  function disposeClock() {
    clockRef.current?.dispose();
    clockRef.current = null;
  }

  function resetPlayback(nextDuration: number) {
    autoplayRef.current = false;
    heldRef.current = false;
    setLoop(null);
    setLooping(false);
    setDuration(nextDuration);
    time.set(0);
    setStarted(false);
    setAudioBlocked(false);
    setPlaying(false);
  }

  function clear() {
    loadGenerationRef.current++;
    hitsounds.clear();
    disposeClock();
    resetPlayback(0);
  }

  async function load(options: LoadSongOptions) {
    const generation = ++loadGenerationRef.current;
    const decoded =
      options.audioData === null
        ? null
        : await createAudioClock({ audioData: options.audioData, songBpm: options.songBpm, volume: options.volume });
    const clock =
      decoded === null || decoded.isErr()
        ? createSilentClock(options.fallbackDuration, options.songBpm)
        : decoded.value;
    if (generation !== loadGenerationRef.current || options.shouldCommit?.() === false) {
      clock.dispose();
      return null;
    }
    disposeClock();
    if (decoded?.isErr() === true) options.onAudioDecodeError();
    clock.setAudioOffset(settingsRef.current.audioOffsetMs / 1000);
    clock.setRate(playbackRate);
    clockRef.current = clock;
    hitsounds.load(options.hitsoundEvents);
    resetPlayback(clock.duration);
    return clock;
  }

  function play({ autoplay = false }: { autoplay?: boolean } = {}) {
    const clock = clockRef.current;
    if (clock === null) return undefined;
    autoplayRef.current = autoplay;
    heldRef.current = false;
    if (clock.isPlaying()) return true;
    if (clock.currentTime() >= clock.duration) {
      clock.seek(0);
      hitsounds.seek(0);
      time.set(0);
    }
    if (settings.hitsounds) hitsounds.resume();
    clock.play();
    const nextPlaying = clock.isPlaying();
    setStarted(true);
    setAudioBlocked(false);
    setPlaying(nextPlaying);
    return nextPlaying;
  }

  function endSilentLoop(clock: SongClock) {
    if (looping) {
      clock.setLoop(null);
      setLooping(false);
    }
    hitsounds.seek(clock.currentTime());
  }

  function changeLoop(next: LoopWindow | null) {
    const clock = clockRef.current;
    if (clock === null) return;
    if (next !== null && (clock.currentTime() < next.start || clock.currentTime() >= next.end)) seek(next.start);
    clock.setLoop(next);
    setLoop(next);
  }

  function toggleLoop(songBpm: number) {
    const clock = clockRef.current;
    if (clock === null) return;
    if (loop !== null) {
      changeLoop(null);
      return;
    }
    const start = songBpmTimeToSeconds(Math.floor(secondsToSongBpmTime(clock.currentTime(), songBpm)), songBpm);
    const end = Math.min(start + songBpmTimeToSeconds(defaultLoopBeats, songBpm), clock.duration);
    if (end > start) changeLoop({ start, end });
  }

  function startLoop(center: number, length: number) {
    const clock = clockRef.current;
    if (clock === null) return;
    const loop = loopWindow(center, length, clock.duration);
    seek(loop.start);
    clock.setVolume(0);
    play();
    clock.setLoop(loop);
    setLooping(true);
  }

  function pause() {
    const clock = clockRef.current;
    if (clock === null) return false;
    endSilentLoop(clock);
    if (clock.isPlaying()) clock.pause();
    hitsounds.suspend();
    autoplayRef.current = false;
    heldRef.current = false;
    setAudioBlocked(false);
    setPlaying(false);
    return false;
  }

  function stop() {
    const clock = clockRef.current;
    if (clock === null) return;
    pause();
    clock.seek(0);
    hitsounds.seek(0);
    time.set(0);
    setStarted(false);
  }

  function togglePlay() {
    const clock = clockRef.current;
    if (clock === null) return undefined;
    return heldRef.current || clock.isPlaying() ? pause() : play();
  }

  function hold() {
    const clock = clockRef.current;
    if (clock?.isPlaying() !== true) return;
    clock.pause();
    heldRef.current = true;
  }

  function release() {
    if (!heldRef.current) return;
    heldRef.current = false;
    clockRef.current?.play();
  }

  function unlockHitsounds() {
    hitsounds.resume();
  }

  async function unlockAudio() {
    const clock = clockRef.current;
    if (clock === null) return false;
    const unlocked = await clock.unlockAudio();
    if (unlocked) autoplayRef.current = false;
    setAudioBlocked(!unlocked || clock.audioBlocked());
    return unlocked;
  }

  function seek(target: number) {
    const clock = clockRef.current;
    if (clock === null) return;
    endSilentLoop(clock);
    const next = Math.min(Math.max(target, 0), clock.duration);
    if (loop !== null && (next < loop.start || next >= loop.end)) {
      clock.setLoop(null);
      setLoop(null);
    }
    clock.seek(next);
    hitsounds.seek(next);
    time.set(next);
  }

  function seekBeats(beats: number, songBpm: number) {
    const clock = clockRef.current;
    if (clock === null) return;
    seek(clock.currentTime() + songBpmTimeToSeconds(beats, songBpm));
  }

  async function renderAudio({ start, end }: LoopWindow, sounds: ('song' | 'hitsounds')[]) {
    const clock = clockRef.current;
    if (clock === null || sounds.length === 0) return null;
    const rate = clock.getRate();
    const seconds = (end - start) / rate;
    const context = new OfflineAudioContext(2, Math.ceil(seconds * mixSampleRate), mixSampleRate);
    if (clock.audio !== null && sounds.includes('song')) {
      const source = context.createBufferSource();
      const gain = context.createGain();
      const fade = Math.min(mixFadeSeconds, seconds / 2);
      source.buffer = clock.audio;
      source.playbackRate.value = rate;
      gain.gain.setValueAtTime(0, 0);
      gain.gain.linearRampToValueAtTime(settings.songVolume, fade);
      gain.gain.setValueAtTime(settings.songVolume, seconds - fade);
      gain.gain.linearRampToValueAtTime(0, seconds);
      source.connect(gain).connect(context.destination);
      source.start(0, start);
    }
    const mix = await context.startRendering();
    if (sounds.includes('hitsounds')) await hitsounds.mixInto(mix, { start, rate, volume: settings.hitsoundVolume });
    return mix;
  }

  function setHitsoundEvents(events: HitsoundEvent[]) {
    hitsounds.load(events);
    hitsounds.seek(clockRef.current?.currentTime() ?? 0);
  }

  function setPlaybackRate(rate: number) {
    setPlaybackRateState(rate);
    const clock = clockRef.current;
    if (clock === null) return;
    endSilentLoop(clock);
    clock.setRate(rate);
  }

  return {
    audioBlocked,
    beatStep: beatStepNumerator / beatStepDenominator,
    beatStepDenominator,
    beatStepNumerator,
    changeLoop,
    clear,
    clockRef,
    duration,
    ended,
    hold,
    load,
    loop,
    looping,
    playbackRate,
    pause,
    play,
    playing,
    release,
    renderAudio,
    seek,
    seekBeats,
    setBeatStepDenominator,
    setBeatStepNumerator,
    setHitsoundEvents,
    setPlaybackRate,
    startLoop,
    started,
    stop,
    time,
    toggleLoop,
    togglePlay,
    unlockAudio,
    unlockHitsounds,
  };
}

export type SongTransport = ReturnType<typeof useSongTransport>;
