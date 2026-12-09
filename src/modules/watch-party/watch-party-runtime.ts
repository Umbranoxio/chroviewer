import { env } from '../../env';
import type {
  WatchPartySelfCapabilities,
  WatchPartyState,
} from '../live/generated/proto/scoresaber/live/v1/watch_party_pb';
import { sendSocketBytes } from '../live/live-runtime';
import { ludusWebSocketUrl } from '../live/ludus-protocol';
import { createWatchPartyClockEstimator, type WatchPartyClockEstimator } from './watch-party-clock';
import type { WatchPartySession } from './watch-party-session';

export type WatchPartyConnectionState =
  | { phase: 'idle' }
  | { phase: 'connecting'; socket: WebSocket | null }
  | {
      phase: 'connected';
      socket: WebSocket;
      connectionId: string;
      matchId: string;
      heartbeatId: number;
      pendingHeartbeats: Map<bigint, number>;
    }
  | { phase: 'reconnecting'; timerId: number };

export type WatchPartyMapSyncState =
  | { phase: 'empty' }
  | { phase: 'loading'; key: string; generation: number; abort: AbortController }
  | { phase: 'ready'; key: string }
  | { phase: 'failed'; key: string };

export type WatchPartyHostMapRequest =
  | { phase: 'idle' }
  | { phase: 'fetching'; abort: AbortController }
  | { phase: 'awaiting-state'; key: string };

export interface WatchPartyRuntime {
  clock: WatchPartyClockEstimator;
  connection: WatchPartyConnectionState;
  heartbeatIntervalMs: number;
  hostMapRequest: WatchPartyHostMapRequest;
  lastReceivedSequence: bigint;
  mapLoadGeneration: number;
  mapSync: WatchPartyMapSyncState;
  outgoingSequence: bigint;
  pendingChatMessageIds: string[];
  reconnectAttempt: number;
  revision: bigint | null;
  selfCapabilities: WatchPartySelfCapabilities | undefined;
  session: WatchPartySession | null;
  state: WatchPartyState | undefined;
  websocketUrl: string;
}

export function createWatchPartyRuntime(): WatchPartyRuntime {
  return {
    clock: createWatchPartyClockEstimator(),
    connection: { phase: 'idle' },
    heartbeatIntervalMs: 5000,
    hostMapRequest: { phase: 'idle' },
    lastReceivedSequence: 0n,
    mapLoadGeneration: 0,
    mapSync: { phase: 'empty' },
    outgoingSequence: 1n,
    pendingChatMessageIds: [],
    reconnectAttempt: 0,
    revision: null,
    selfCapabilities: undefined,
    session: null,
    state: undefined,
    websocketUrl: ludusWebSocketUrl(env.VITE_LUDUS_URL),
  };
}

export function activeWatchPartySocket(connection: WatchPartyConnectionState) {
  return connection.phase === 'connecting' || connection.phase === 'connected' ? connection.socket : null;
}

export function sendWatchPartyEnvelope(
  runtime: WatchPartyRuntime,
  encode: (sequence: bigint, connectionId: string) => Uint8Array<ArrayBuffer>,
) {
  const connection = runtime.connection;
  if (connection.phase !== 'connected' || connection.connectionId === '') return false;
  return sendSocketBytes(connection.socket, encode(runtime.outgoingSequence++, connection.connectionId));
}
