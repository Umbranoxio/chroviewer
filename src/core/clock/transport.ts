export const MIN_PLAYBACK_RATE = 0.01;
export const MAX_PLAYBACK_RATE = 2;

export type TransportState =
  | { playing: false; rate: number; songTime: number }
  | { playing: true; rate: number; anchorNow: number; anchorSongTime: number };

export function createTransport(): TransportState {
  return { playing: false, rate: 1, songTime: 0 };
}

export function songTimeAt(state: TransportState, now: number): number {
  return state.playing ? state.anchorSongTime + (now - state.anchorNow) * state.rate : state.songTime;
}

export function transportPlay(state: TransportState, now: number): TransportState {
  return state.playing ? state : { playing: true, rate: state.rate, anchorNow: now, anchorSongTime: state.songTime };
}

export function transportPause(state: TransportState, now: number): TransportState {
  return state.playing ? { playing: false, rate: state.rate, songTime: songTimeAt(state, now) } : state;
}

export function transportSeek(state: TransportState, now: number, songTime: number): TransportState {
  return state.playing
    ? { playing: true, rate: state.rate, anchorNow: now, anchorSongTime: songTime }
    : { playing: false, rate: state.rate, songTime };
}

export function transportSetRate(state: TransportState, now: number, rate: number): TransportState {
  return state.playing
    ? { playing: true, rate, anchorNow: now, anchorSongTime: songTimeAt(state, now) }
    : { playing: false, rate, songTime: state.songTime };
}
