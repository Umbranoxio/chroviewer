import { Result } from 'better-result';

import type { SongClock } from '../../core/clock/song-clock';
import type { Replay } from '../../core/replay/types';
import { env } from '../../env';
import { LudusPlayState } from './generated/proto/scoresaber/live/v1/common_pb';
import type { ReplayStreamPacket } from './generated/proto/scoresaber/live/v1/replay_stream_pb';
import type { LivePlaybackBuffer } from './generated/proto/scoresaber/live/v1/room_state_pb';
import type { ScheduledReplayPause } from './live-playback';
import type { LiveExperienceState, LiveTarget } from './live-types';
import { ludusWebSocketUrl } from './ludus-protocol';

export const reconnectDelays = [500, 1000, 2000, 4000, 8000, 10_000];
export const maxBufferedPackets = 240;

const retainedHistorySeconds = 30;

export const initialLiveState: LiveExperienceState = {
  audioBlocked: false,
  canChat: false,
  chatError: false,
  messages: [],
  pendingChatMessageIds: [],
  playState: LudusPlayState.UNSPECIFIED,
  status: 'connecting',
  viewerCount: null,
};

export type LiveConnectionState =
  | { phase: 'idle' }
  | { phase: 'connecting'; socket: WebSocket | null }
  | { phase: 'connected'; socket: WebSocket; connectionId: string; followed: boolean; heartbeatId: number }
  | { phase: 'reconnecting'; timerId: number };

export interface LiveRuntime {
  bufferedPackets: ReplayStreamPacket[];
  connection: LiveConnectionState;
  currentStreamId: string;
  heartbeatIntervalMs: number;
  lastPlaybackDelayIncreaseAt: number;
  lastPruneAt: number;
  lastReceivedSequence: bigint;
  lastReplaySequence: bigint;
  latestFrameTime: number;
  latestSongTime: number;
  mapLoaded: boolean;
  outgoingSequence: bigint;
  pendingChatMessageIds: string[];
  pendingPauseEvents: ScheduledReplayPause[];
  playbackAttemptPending: boolean;
  playbackClock: SongClock | null;
  playbackDelay: number;
  playbackMaxDelay: number;
  playbackMinDelay: number;
  playbackRate: number;
  playbackRecommendedDelay: number;
  playbackStarted: boolean;
  receivedPoseFrameCount: number;
  reconnectAttempt: number;
  replay: Replay | null;
  sessionPlayerId: string;
  streamEnding: boolean;
  streamPaused: boolean;
  targetMatchId: string;
  websocketUrl: string;
}

export function createLiveRuntime(target: LiveTarget): LiveRuntime {
  return {
    bufferedPackets: [],
    connection: { phase: 'idle' },
    currentStreamId: '',
    heartbeatIntervalMs: 5000,
    lastPlaybackDelayIncreaseAt: Number.NEGATIVE_INFINITY,
    lastPruneAt: 0,
    lastReceivedSequence: 0n,
    lastReplaySequence: 0n,
    latestFrameTime: 0,
    latestSongTime: 0,
    mapLoaded: false,
    outgoingSequence: 1n,
    pendingChatMessageIds: [],
    pendingPauseEvents: [],
    playbackAttemptPending: false,
    playbackClock: null,
    playbackDelay: 1,
    playbackMaxDelay: 6,
    playbackMinDelay: 1,
    playbackRate: 1,
    playbackRecommendedDelay: 1.5,
    playbackStarted: false,
    receivedPoseFrameCount: 0,
    reconnectAttempt: 0,
    replay: null,
    sessionPlayerId: target.watcherPlayerId ?? '',
    streamEnding: false,
    streamPaused: false,
    targetMatchId: target.matchId ?? (target.roomId === undefined ? `player:${target.playerId}` : ''),
    websocketUrl: ludusWebSocketUrl(env.VITE_LUDUS_URL),
  };
}

export function reconnectDelayFor(attempt: number) {
  return reconnectDelays[Math.min(attempt, reconnectDelays.length - 1)] ?? 10_000;
}

export function sendSocketBytes(socket: WebSocket | null, bytes: Uint8Array<ArrayBuffer>) {
  if (socket?.readyState !== WebSocket.OPEN) return false;
  return Result.try(() => {
    socket.send(bytes);
  }).isOk();
}

export function detachAndCloseSocket(socket: WebSocket | null) {
  if (socket === null) return;
  socket.onopen = null;
  socket.onmessage = null;
  socket.onerror = null;
  socket.onclose = null;
  socket.close();
}

export function applyLivePlaybackBuffer(runtime: LiveRuntime, buffer: LivePlaybackBuffer | undefined) {
  if (buffer === undefined) return;
  runtime.playbackMinDelay = Math.max(0.05, buffer.minDelayMs / 1000);
  runtime.playbackMaxDelay = Math.max(runtime.playbackMinDelay, buffer.maxDelayMs / 1000);
  runtime.playbackRecommendedDelay = Math.min(
    runtime.playbackMaxDelay,
    Math.max(runtime.playbackMinDelay, (buffer.recommendedDelayMs || buffer.minDelayMs) / 1000),
  );
  runtime.playbackDelay = Math.min(runtime.playbackMaxDelay, Math.max(runtime.playbackDelay, runtime.playbackMinDelay));
}

export function resetLiveStream(runtime: LiveRuntime) {
  runtime.currentStreamId = '';
  runtime.lastReplaySequence = 0n;
  runtime.latestFrameTime = 0;
  runtime.latestSongTime = 0;
  runtime.mapLoaded = false;
  runtime.pendingPauseEvents = [];
  runtime.playbackAttemptPending = false;
  runtime.playbackClock = null;
  runtime.playbackRate = 1;
  runtime.playbackStarted = false;
  runtime.receivedPoseFrameCount = 0;
  runtime.replay = null;
  runtime.streamEnding = false;
  runtime.streamPaused = false;
}

export function replayPacketTargetsPlayer(packet: ReplayStreamPacket, playerId: string) {
  let packetPlayerId = packet.playerId;
  if (packetPlayerId === '' && packet.body.case === 'start') {
    packetPlayerId = packet.body.value.player?.playerId ?? '';
  }
  return packetPlayerId === '' || packetPlayerId === playerId;
}

export function acceptLiveReplayPacket(runtime: LiveRuntime, packet: ReplayStreamPacket) {
  if (runtime.currentStreamId !== '' && packet.streamId !== runtime.currentStreamId) return false;
  const sequence =
    packet.body.case === 'chunk' || packet.body.case === 'end' ? (packet.body.value.cursor?.sequence ?? 0n) : 0n;
  if (sequence === 0n) return true;
  if (sequence <= runtime.lastReplaySequence) return false;
  if (runtime.lastReplaySequence > 0n && sequence > runtime.lastReplaySequence + 1n) increasePlaybackDelay(runtime);
  runtime.lastReplaySequence = sequence;
  return true;
}

export function increasePlaybackDelay(runtime: LiveRuntime) {
  const now = performance.now();
  if (now - runtime.lastPlaybackDelayIncreaseAt < 500) return;
  runtime.lastPlaybackDelayIncreaseAt = now;
  runtime.playbackDelay = Math.min(
    runtime.playbackMaxDelay,
    runtime.playbackDelay < runtime.playbackRecommendedDelay
      ? runtime.playbackRecommendedDelay
      : runtime.playbackDelay + 0.35,
  );
}

export function pruneLiveReplay(runtime: LiveRuntime, time: number) {
  const replay = runtime.replay;
  if (replay === null || time - runtime.lastPruneAt < 2) return;
  runtime.lastPruneAt = time;
  const cutoff = time - retainedHistorySeconds;
  if (cutoff <= 0) return;
  let poseIndex = 0;
  while (poseIndex + 1 < replay.poses.length && (replay.poses[poseIndex + 1]?.time ?? 0) < cutoff) poseIndex++;
  if (poseIndex > 0) replay.poses.splice(0, poseIndex);
}
