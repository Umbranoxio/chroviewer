import { useCallback, useEffect, useRef, useState } from 'react';

import { create } from '@bufbuild/protobuf';
import { Result } from 'better-result';
import { useTranslations } from 'use-intl';

import type { SourceResult } from '../../sources/source-types';
import type { LiveChatMessage } from '../live/generated/proto/scoresaber/live/v1/chat_pb';
import type { LudusEnvelope } from '../live/generated/proto/scoresaber/live/v1/ludus_pb';
import {
  WatchPartyMapSchema,
  WatchPartyPlaybackState,
  WatchPartyViewerSettingsSchema,
  type WatchPartyParticipant,
  type WatchPartySelfCapabilities,
  type WatchPartyState,
} from '../live/generated/proto/scoresaber/live/v1/watch_party_pb';
import {
  createOptimisticChatMessage,
  dropPendingChatMessages,
  mergeChatSnapshot,
  retainedChatMessages,
  upsertChatMessage,
} from '../live/live-chat-state';
import { detachAndCloseSocket, reconnectDelayFor, sendSocketBytes } from '../live/live-runtime';
import {
  decodeLudusEnvelope,
  encodeChatEnvelope,
  encodeClearWatchPartyMapEnvelope,
  encodeHeartbeatEnvelope,
  encodeMuteWatchPartyParticipantEnvelope,
  encodeSetWatchPartyMapEnvelope,
  encodeSetWatchPartyPlaybackStateEnvelope,
  encodeSetWatchPartyViewerSettingsEnvelope,
  encodeUnmuteWatchPartyParticipantEnvelope,
  encodeWatchPartyConnectEnvelope,
  ludusWebSocketUrl,
} from '../live/ludus-protocol';
import type { useSongTransport } from '../viewer/use-song-transport';
import type { DifficultyRow, MapIdentity } from '../viewer/viewer-types';
import { addEnvelopeClockSample, addHeartbeatClockSample, estimatedServerUnixMs } from './watch-party-clock';
import {
  isWatchPartyBeatSaverId,
  selectAuthoritativeWatchPartyRow,
  selectWatchPartySetRow,
  watchPartyMapKey,
} from './watch-party-map';
import {
  activeWatchPartySocket,
  createWatchPartyRuntime,
  sendWatchPartyEnvelope,
  type WatchPartyHostMapRequest,
  type WatchPartyMapSyncState,
  type WatchPartyRuntime,
} from './watch-party-runtime';
import { fetchWatchPartySession, type WatchPartySession } from './watch-party-session';
import { acceptWatchPartyRevision, sameWatchPartyMap, watchPartyTargetTime } from './watch-party-state';

interface LoadedWatchPartyMap {
  identity: MapIdentity;
  rows: DifficultyRow[];
}

interface WatchPartySources {
  clearSource(): void;
  loadWatchPartyMapByHash(hash: string, signal?: AbortSignal): Promise<SourceResult<LoadedWatchPartyMap | null>>;
  loadWatchPartyMapById(input: string, signal?: AbortSignal): Promise<SourceResult<LoadedWatchPartyMap | null>>;
  mapIdentity: MapIdentity | null;
  rows: DifficultyRow[];
  songBpm: number;
}

type SongTransport = ReturnType<typeof useSongTransport>;

interface WatchPartySessionSelection {
  selectDifficulty(row: DifficultyRow, initialBeat?: number): Promise<boolean | undefined>;
  selectedKey: string;
  viewerReady: boolean;
}

interface UseWatchPartyExperienceOptions {
  partyPlayerId: string | null;
  session: WatchPartySessionSelection;
  setError: (message: string) => void;
  sources: WatchPartySources;
  transport: Pick<
    SongTransport,
    'audioBlocked' | 'clockRef' | 'pause' | 'play' | 'seek' | 'setPlaybackRate' | 'stop' | 'unlockAudio'
  >;
}

export type WatchPartyStatus = 'idle' | 'connecting' | 'connected' | 'loading' | 'reconnecting' | 'error';

interface WatchPartyViewState {
  chatError: boolean;
  connected: boolean;
  messages: LiveChatMessage[];
  participants: WatchPartyParticipant[];
  pendingChatMessageIds: string[];
  selfCapabilities: WatchPartySelfCapabilities | undefined;
  serverState: WatchPartyState | undefined;
  session: WatchPartySession | null;
  status: WatchPartyStatus;
}

const initialViewState: WatchPartyViewState = {
  chatError: false,
  connected: false,
  messages: [],
  participants: [],
  pendingChatMessageIds: [],
  selfCapabilities: undefined,
  serverState: undefined,
  session: null,
  status: 'idle',
};

const tokenRefreshLeewayMs = 10_000;
const hardSeekThresholdSeconds = 0.25;
const softDriftThresholdSeconds = 0.03;

export function useWatchPartyExperience(options: UseWatchPartyExperienceOptions) {
  const t = useTranslations('watchParty');
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const runtimeRef = useRef<WatchPartyRuntime | null>(null);
  const [view, setView] = useState<WatchPartyViewState>(initialViewState);
  const [hostMapLoading, setHostMapLoading] = useState(false);
  const [mapSyncPhase, setMapSyncPhase] = useState<WatchPartyMapSyncState['phase']>('empty');

  const setMapSync = useCallback((runtime: WatchPartyRuntime, next: WatchPartyMapSyncState, cancelPrevious = false) => {
    if (cancelPrevious && runtime.mapSync.phase === 'loading') runtime.mapSync.abort.abort();
    runtime.mapSync = next;
    setMapSyncPhase(next.phase);
  }, []);

  const setHostMapRequest = useCallback(
    (runtime: WatchPartyRuntime, next: WatchPartyHostMapRequest, cancelPrevious = false) => {
      if (cancelPrevious && runtime.hostMapRequest.phase === 'fetching') runtime.hostMapRequest.abort.abort();
      runtime.hostMapRequest = next;
      setHostMapLoading(next.phase !== 'idle');
    },
    [],
  );

  const applyPlayback = useCallback(() => {
    const runtime = runtimeRef.current;
    const state = runtime?.state;
    const transport = optionsRef.current.transport;
    const clock = transport.clockRef.current;
    if (runtime === null || state === undefined || clock === null || runtime.mapSync.phase !== 'ready') return;
    const rate = state.playbackRate > 0 ? state.playbackRate : 1;
    const target = watchPartyTargetTime(state, estimatedServerUnixMs(runtime.clock, Date.now()), clock.duration);

    if (state.playbackState === WatchPartyPlaybackState.STOPPED) {
      transport.setPlaybackRate(rate);
      transport.stop();
      return;
    }
    if (state.playbackState === WatchPartyPlaybackState.PAUSED) {
      transport.setPlaybackRate(rate);
      transport.pause();
      if (Math.abs(clock.currentTime() - target) > softDriftThresholdSeconds) transport.seek(target);
      return;
    }
    if (state.playbackState !== WatchPartyPlaybackState.PLAYING) {
      transport.pause();
      return;
    }
    if (clock.duration <= 0 || target >= clock.duration) {
      transport.setPlaybackRate(rate);
      transport.pause();
      transport.seek(clock.duration);
      return;
    }

    const drift = target - clock.currentTime();
    if (!clock.isPlaying()) {
      transport.setPlaybackRate(rate);
      transport.seek(target);
      transport.play({ autoplay: true });
      return;
    }
    if (Math.abs(drift) > hardSeekThresholdSeconds) {
      transport.setPlaybackRate(rate);
      transport.seek(target);
      return;
    }
    const correction = Math.abs(drift) > softDriftThresholdSeconds ? Math.min(0.02, Math.max(-0.02, drift * 0.1)) : 0;
    transport.setPlaybackRate(rate * (1 + correction));
  }, []);

  const ensureAuthoritativeMap = useCallback(async () => {
    const runtime = runtimeRef.current;
    const state = runtime?.state;
    if (runtime === null || state === undefined) return;
    const activeRuntime = runtime;
    const map = state.map;
    if (map === undefined) {
      activeRuntime.mapLoadGeneration++;
      setMapSync(activeRuntime, { phase: 'empty' }, true);
      optionsRef.current.transport.stop();
      const sources = optionsRef.current.sources;
      if (sources.mapIdentity !== null || sources.rows.length > 0 || sources.songBpm > 0) sources.clearSource();
      setView((current) => ({ ...current, status: current.status === 'error' ? 'error' : 'connected' }));
      return;
    }

    const mapKey = watchPartyMapKey(map);
    if (activeRuntime.mapSync.phase === 'ready' && activeRuntime.mapSync.key === mapKey) {
      applyPlayback();
      return;
    }
    if (!optionsRef.current.session.viewerReady) return;
    if (activeRuntime.mapSync.phase === 'loading' && activeRuntime.mapSync.key === mapKey) return;

    const sources = optionsRef.current.sources;
    const sourceMatches = sources.mapIdentity?.hash.toLowerCase() === map.hash.toLowerCase() && sources.rows.length > 0;
    if (sourceMatches && sources.songBpm <= 0) return;

    const generation = ++activeRuntime.mapLoadGeneration;
    const abort = new AbortController();
    setMapSync(activeRuntime, { phase: 'loading', key: mapKey, generation, abort }, true);
    setView((current) => ({ ...current, status: 'loading' }));

    function isCurrentLoad() {
      const currentMap = runtimeRef.current?.state?.map;
      return (
        runtimeRef.current === activeRuntime &&
        generation === activeRuntime.mapLoadGeneration &&
        currentMap !== undefined &&
        watchPartyMapKey(currentMap) === mapKey
      );
    }

    function failMapLoad(message: string) {
      setMapSync(activeRuntime, { phase: 'failed', key: mapKey });
      setView((current) => ({ ...current, status: 'error' }));
      optionsRef.current.setError(message);
    }

    if (!sourceMatches) {
      sources.clearSource();
      const loaded = await sources.loadWatchPartyMapByHash(map.hash, abort.signal);
      if (loaded.isErr()) {
        if (!abort.signal.aborted && generation === activeRuntime.mapLoadGeneration) failMapLoad(t('errors.mapLoad'));
        return;
      }
      if (loaded.value === null || abort.signal.aborted || !isCurrentLoad()) return;
      setMapSync(activeRuntime, { phase: 'empty' });
      const latestSources = optionsRef.current.sources;
      if (
        latestSources.mapIdentity?.hash.toLowerCase() === map.hash.toLowerCase() &&
        latestSources.rows.length > 0 &&
        latestSources.songBpm > 0
      ) {
        void ensureAuthoritativeMap();
      }
      return;
    }

    const row = selectAuthoritativeWatchPartyRow(sources.rows, map);
    if (row === undefined) {
      failMapLoad(t('errors.difficultyMissing'));
      return;
    }
    const selected = await optionsRef.current.session.selectDifficulty(row);
    if (!isCurrentLoad()) return;
    if (selected !== true) {
      failMapLoad(t('errors.mapLoad'));
      return;
    }
    setMapSync(activeRuntime, { phase: 'ready', key: mapKey });
    setView((current) => ({ ...current, status: 'connected' }));
    applyPlayback();
  }, [applyPlayback, setMapSync, t]);

  useEffect(() => {
    if (!options.session.viewerReady) return;
    void ensureAuthoritativeMap();
  }, [
    ensureAuthoritativeMap,
    options.session.viewerReady,
    options.sources.mapIdentity?.hash,
    options.sources.rows.length,
    options.sources.songBpm,
  ]);

  useEffect(() => {
    const partyPlayerId = options.partyPlayerId;
    if (partyPlayerId === null) {
      runtimeRef.current = null;
      setView(initialViewState);
      setMapSyncPhase('empty');
      setHostMapLoading(false);
      return;
    }
    const activePartyPlayerId = partyPlayerId;

    let disposed = false;
    const sessionAbort = new AbortController();
    const runtime = createWatchPartyRuntime();
    runtimeRef.current = runtime;
    setView({ ...initialViewState, status: 'connecting' });
    setMapSyncPhase('empty');
    setHostMapLoading(false);

    void connect();
    const driftId = window.setInterval(applyPlayback, 1000);
    return () => {
      disposed = true;
      sessionAbort.abort();
      window.clearInterval(driftId);
      closeConnection();
      runtime.mapLoadGeneration++;
      if (runtime.mapSync.phase === 'loading') runtime.mapSync.abort.abort();
      if (runtime.hostMapRequest.phase === 'fetching') runtime.hostMapRequest.abort.abort();
      optionsRef.current.transport.setPlaybackRate(1);
      optionsRef.current.transport.pause();
      optionsRef.current.sources.clearSource();
      if (runtimeRef.current === runtime) runtimeRef.current = null;
    };

    async function connect() {
      if (disposed || runtimeRef.current !== runtime) return;
      runtime.connection = { phase: 'connecting', socket: null };
      updateStatus(runtime.reconnectAttempt === 0 ? 'connecting' : 'reconnecting');
      const session = await validSession();
      if (disposed || runtimeRef.current !== runtime) return;
      if (session === null) {
        updateStatus('error');
        optionsRef.current.setError(t('errors.session'));
        scheduleReconnect();
        return;
      }
      const socketResult = Result.try(() => new WebSocket(runtime.websocketUrl));
      if (socketResult.isErr()) {
        scheduleReconnect();
        return;
      }
      const socket = socketResult.value;
      socket.binaryType = 'arraybuffer';
      runtime.connection = { phase: 'connecting', socket };
      runtime.revision = null;
      socket.onopen = () => {
        if (disposed || activeWatchPartySocket(runtime.connection) !== socket) return;
        const sent = sendSocketBytes(
          socket,
          encodeWatchPartyConnectEnvelope(session.authToken, session.viewer?.playerId, runtime.outgoingSequence++),
        );
        if (!sent) scheduleReconnect();
      };
      socket.onmessage = (event: MessageEvent<ArrayBuffer>) => {
        if (!disposed && activeWatchPartySocket(runtime.connection) === socket) handleEnvelope(event.data);
      };
      socket.onerror = () => {
        if (!disposed && activeWatchPartySocket(runtime.connection) === socket) updateStatus('reconnecting');
      };
      socket.onclose = () => {
        if (disposed || activeWatchPartySocket(runtime.connection) !== socket) return;
        scheduleReconnect();
      };
    }

    async function validSession() {
      if (runtime.session !== null && runtime.session.expiresAtUnixMs > Date.now() + tokenRefreshLeewayMs) {
        return runtime.session;
      }
      const result = await fetchWatchPartySession(activePartyPlayerId, sessionAbort.signal);
      if (result.isErr()) return null;
      runtime.session = result.value;
      setView((current) => ({ ...current, session: result.value }));
      return result.value;
    }

    function closeConnection() {
      const connection = runtime.connection;
      runtime.connection = { phase: 'idle' };
      runtime.selfCapabilities = undefined;
      if (connection.phase === 'reconnecting') {
        window.clearTimeout(connection.timerId);
      } else if (connection.phase === 'connected') {
        window.clearTimeout(connection.heartbeatId);
        connection.pendingHeartbeats.clear();
        detachAndCloseSocket(connection.socket);
      } else if (connection.phase === 'connecting') {
        detachAndCloseSocket(connection.socket);
      }
      setView((current) => ({ ...current, connected: false, participants: [], selfCapabilities: undefined }));
    }

    function scheduleReconnect(delayOverride?: number) {
      if (disposed || runtime.connection.phase === 'reconnecting') return;
      failPendingChatMessages();
      setHostMapRequest(runtime, { phase: 'idle' }, true);
      closeConnection();
      const delay = delayOverride ?? reconnectDelayFor(runtime.reconnectAttempt++);
      updateStatus('reconnecting');
      const timerId = window.setTimeout(
        () => {
          void connect();
        },
        Math.max(50, delay),
      );
      runtime.connection = { phase: 'reconnecting', timerId };
    }

    function scheduleHeartbeat() {
      const connection = runtime.connection;
      if (connection.phase !== 'connected') return;
      window.clearTimeout(connection.heartbeatId);
      connection.heartbeatId = window.setTimeout(
        () => {
          if (runtime.connection !== connection) return;
          if (connection.connectionId !== '') {
            const sequence = runtime.outgoingSequence++;
            connection.pendingHeartbeats.set(sequence, Date.now());
            const sent = sendSocketBytes(
              connection.socket,
              encodeHeartbeatEnvelope(runtime.lastReceivedSequence, sequence, connection.connectionId),
            );
            if (!sent) {
              scheduleReconnect();
              return;
            }
          }
          scheduleHeartbeat();
        },
        Math.max(1000, runtime.heartbeatIntervalMs),
      );
    }

    function updateStatus(status: WatchPartyStatus) {
      setView((current) => (current.status === status ? current : { ...current, status }));
    }

    function handleEnvelope(bytes: ArrayBuffer) {
      const decoded = decodeLudusEnvelope(bytes);
      if (decoded.isErr()) return;
      const envelope = decoded.value;
      const receivedUnixMs = Date.now();
      if (envelope.sequence > runtime.lastReceivedSequence) runtime.lastReceivedSequence = envelope.sequence;
      addServerClockSample(envelope, receivedUnixMs);
      const body = envelope.body;
      switch (body.case) {
        case 'connectAccepted': {
          const socket = activeWatchPartySocket(runtime.connection);
          if (socket === null) break;
          if (runtime.connection.phase === 'connected') window.clearTimeout(runtime.connection.heartbeatId);
          const connectionId = body.value.connectionId || envelope.connectionId;
          runtime.connection = {
            phase: 'connected',
            socket,
            connectionId,
            matchId: body.value.currentMatchId,
            heartbeatId: 0,
            pendingHeartbeats: new Map(),
          };
          runtime.heartbeatIntervalMs = body.value.heartbeatIntervalMs || 5000;
          runtime.reconnectAttempt = 0;
          scheduleHeartbeat();
          setView((current) => ({ ...current, connected: connectionId !== '', status: 'connected' }));
          break;
        }
        case 'watchPartyStateSnapshot':
          acceptState(body.value.state);
          break;
        case 'watchPartyRosterSnapshot':
          runtime.selfCapabilities = body.value.selfCapabilities;
          setView((current) => ({
            ...current,
            participants: body.value.participants,
            selfCapabilities: body.value.selfCapabilities,
          }));
          break;
        case 'chatSnapshot': {
          const matchId = runtime.connection.phase === 'connected' ? runtime.connection.matchId : '';
          if (matchId !== '' && body.value.matchId !== matchId) break;
          setView((current) => ({
            ...current,
            messages: mergeChatSnapshot(current.messages, body.value.messages, runtime.pendingChatMessageIds),
          }));
          break;
        }
        case 'chatMessage': {
          const matchId = runtime.connection.phase === 'connected' ? runtime.connection.matchId : '';
          if (matchId !== '' && body.value.matchId !== matchId) break;
          const acceptedPending = runtime.pendingChatMessageIds.includes(body.value.messageId);
          runtime.pendingChatMessageIds = runtime.pendingChatMessageIds.filter(
            (messageId) => messageId !== body.value.messageId,
          );
          setView((current) => ({
            ...current,
            chatError: acceptedPending ? false : current.chatError,
            messages: upsertChatMessage(
              current.messages,
              body.value,
              retainedChatMessages + runtime.pendingChatMessageIds.length,
            ),
            pendingChatMessageIds: [...runtime.pendingChatMessageIds],
          }));
          break;
        }
        case 'heartbeatAck':
          break;
        case 'reconnectRequested':
          runtime.websocketUrl = ludusWebSocketUrl(body.value.websocketUrl);
          scheduleReconnect(body.value.retryAfterMs);
          break;
        case 'error': {
          const authFailed = body.value.code === 'auth_failed';
          if (authFailed) runtime.session = null;
          setHostMapRequest(runtime, { phase: 'idle' }, true);
          setView((current) => ({
            ...current,
            session: authFailed ? null : current.session,
            status: body.value.retryable ? current.status : 'error',
          }));
          optionsRef.current.setError(t(authFailed ? 'errors.session' : 'errors.action'));
          void ensureAuthoritativeMap();
          break;
        }
      }
    }

    function addServerClockSample(envelope: LudusEnvelope, receivedUnixMs: number) {
      if (envelope.serverTimeUnixMs <= 0n) return;
      const serverUnixMs = Number(envelope.serverTimeUnixMs);
      if (envelope.body.case === 'heartbeatAck' && runtime.connection.phase === 'connected') {
        const sentUnixMs = runtime.connection.pendingHeartbeats.get(envelope.body.value.highestSeenSequence);
        if (sentUnixMs !== undefined) {
          runtime.connection.pendingHeartbeats.delete(envelope.body.value.highestSeenSequence);
          runtime.clock = addHeartbeatClockSample(runtime.clock, sentUnixMs, receivedUnixMs, serverUnixMs);
          return;
        }
      }
      if (
        envelope.body.case === 'connectAccepted' ||
        envelope.body.case === 'watchPartyStateSnapshot' ||
        envelope.body.case === 'watchPartyRosterSnapshot'
      ) {
        runtime.clock = addEnvelopeClockSample(runtime.clock, serverUnixMs, receivedUnixMs);
      }
    }

    function acceptState(state: WatchPartyState | undefined) {
      if (state === undefined) return;
      const accepted = acceptWatchPartyRevision(runtime.revision, state.revision);
      if (!accepted.accepted) return;
      const previousMap = runtime.state?.map;
      runtime.revision = accepted.next;
      runtime.state = state;
      setView((current) => ({ ...current, serverState: state }));
      if (
        runtime.hostMapRequest.phase === 'awaiting-state' &&
        state.map !== undefined &&
        watchPartyMapKey(state.map) === runtime.hostMapRequest.key
      ) {
        setHostMapRequest(runtime, { phase: 'idle' });
      }
      if (!sameWatchPartyMap(previousMap, state.map)) {
        setMapSync(runtime, { phase: 'empty' }, true);
        void ensureAuthoritativeMap();
      } else if (runtime.mapSync.phase === 'ready') {
        applyPlayback();
      } else {
        void ensureAuthoritativeMap();
      }
    }

    function failPendingChatMessages() {
      if (runtime.pendingChatMessageIds.length === 0) return;
      const pending = runtime.pendingChatMessageIds;
      runtime.pendingChatMessageIds = [];
      setView((current) => ({
        ...current,
        chatError: true,
        messages: dropPendingChatMessages(current.messages, pending),
        pendingChatMessageIds: [],
      }));
    }
  }, [applyPlayback, ensureAuthoritativeMap, options.partyPlayerId, setHostMapRequest, setMapSync, t]);

  const sendCapabilityAction = useCallback(
    (
      capability: 'host' | 'canModerate',
      encode: (sequence: bigint, connectionId: string) => Uint8Array<ArrayBuffer>,
    ) => {
      const runtime = runtimeRef.current;
      if (runtime?.selfCapabilities?.[capability] !== true) return false;
      const sent = sendWatchPartyEnvelope(runtime, encode);
      if (!sent) optionsRef.current.setError(t('errors.action'));
      return sent;
    },
    [t],
  );

  const sendChatMessage = useCallback((text: string) => {
    const runtime = runtimeRef.current;
    const connection = runtime?.connection;
    const message = text.trim();
    if (
      runtime === null ||
      connection?.phase !== 'connected' ||
      connection.connectionId === '' ||
      connection.matchId === '' ||
      runtime.selfCapabilities?.canChat !== true ||
      message === ''
    ) {
      return false;
    }
    const messageId = crypto.randomUUID();
    const sent = sendSocketBytes(
      connection.socket,
      encodeChatEnvelope(connection.matchId, message, runtime.outgoingSequence++, connection.connectionId, messageId),
    );
    if (!sent) return false;
    runtime.pendingChatMessageIds.push(messageId);
    setView((current) => ({
      ...current,
      chatError: false,
      messages: upsertChatMessage(
        current.messages,
        createOptimisticChatMessage({
          lastSequence: current.messages.at(-1)?.roomSequence ?? 0n,
          matchId: connection.matchId,
          messageId,
          senderConnectionId: connection.connectionId,
          senderDisplayName: runtime.session?.viewer?.displayName,
          senderPlayerId: runtime.session?.viewer?.playerId ?? '',
          text: message,
        }),
        retainedChatMessages + runtime.pendingChatMessageIds.length,
      ),
      pendingChatMessageIds: [...runtime.pendingChatMessageIds],
    }));
    return true;
  }, []);

  const setMap = useCallback(
    async (input: string) => {
      const runtime = runtimeRef.current;
      if (runtime?.selfCapabilities?.host !== true || hostMapLoading) return false;
      const beatSaverId = input.trim();
      if (!isWatchPartyBeatSaverId(beatSaverId)) {
        optionsRef.current.setError(t('errors.invalidMapId'));
        return false;
      }
      const abort = new AbortController();
      setHostMapRequest(runtime, { phase: 'fetching', abort }, true);
      runtime.mapLoadGeneration++;
      setMapSync(runtime, { phase: 'empty' }, true);
      setView((current) => ({ ...current, status: 'loading' }));
      const loaded = await optionsRef.current.sources.loadWatchPartyMapById(beatSaverId, abort.signal);
      if (abort.signal.aborted) return false;
      if (loaded.isErr()) {
        setHostMapRequest(runtime, { phase: 'idle' });
        optionsRef.current.setError(t('errors.mapLoad'));
        void ensureAuthoritativeMap();
        return false;
      }
      if (loaded.value === null) return false;
      const row = selectWatchPartySetRow(loaded.value.rows);
      if (row?.infoDifficulty === undefined) {
        setHostMapRequest(runtime, { phase: 'idle' });
        optionsRef.current.setError(t('errors.noPlayableDifficulty'));
        void ensureAuthoritativeMap();
        return false;
      }
      const map = create(WatchPartyMapSchema, {
        beatSaverId: loaded.value.identity.key,
        hash: loaded.value.identity.hash,
        characteristic: row.infoDifficulty.characteristic,
        difficulty: row.infoDifficulty.difficulty,
      });
      const mapKey = watchPartyMapKey(map);
      if (runtime.state?.map !== undefined && watchPartyMapKey(runtime.state.map) === mapKey) {
        setHostMapRequest(runtime, { phase: 'idle' });
        void ensureAuthoritativeMap();
      } else {
        setHostMapRequest(runtime, { phase: 'awaiting-state', key: mapKey });
      }
      const sent = sendWatchPartyEnvelope(runtime, (sequence, connectionId) =>
        encodeSetWatchPartyMapEnvelope(map, sequence, connectionId),
      );
      if (!sent) {
        setHostMapRequest(runtime, { phase: 'idle' });
        optionsRef.current.setError(t('errors.action'));
        void ensureAuthoritativeMap();
      }
      return sent;
    },
    [ensureAuthoritativeMap, hostMapLoading, setHostMapRequest, setMapSync, t],
  );

  const clearMap = useCallback(
    () => sendCapabilityAction('host', encodeClearWatchPartyMapEnvelope),
    [sendCapabilityAction],
  );

  const setPlaybackState = useCallback(
    (playbackState: WatchPartyPlaybackState) =>
      sendCapabilityAction('host', (sequence, connectionId) =>
        encodeSetWatchPartyPlaybackStateEnvelope(playbackState, sequence, connectionId),
      ),
    [sendCapabilityAction],
  );

  const setViewerSettings = useCallback(
    (json: string) => {
      const viewerSettings = create(WatchPartyViewerSettingsSchema, { schemaVersion: 1, json });
      return sendCapabilityAction('host', (sequence, connectionId) =>
        encodeSetWatchPartyViewerSettingsEnvelope(viewerSettings, sequence, connectionId),
      );
    },
    [sendCapabilityAction],
  );

  const muteParticipant = useCallback(
    (connectionId: string) =>
      sendCapabilityAction('canModerate', (sequence, ownConnectionId) =>
        encodeMuteWatchPartyParticipantEnvelope(connectionId, sequence, ownConnectionId),
      ),
    [sendCapabilityAction],
  );

  const unmuteParticipant = useCallback(
    (connectionId: string) =>
      sendCapabilityAction('canModerate', (sequence, ownConnectionId) =>
        encodeUnmuteWatchPartyParticipantEnvelope(connectionId, sequence, ownConnectionId),
      ),
    [sendCapabilityAction],
  );

  const retryMap = useCallback(() => {
    if (runtimeRef.current === null) return;
    void ensureAuthoritativeMap();
  }, [ensureAuthoritativeMap]);

  const unlockAudio = useCallback(async () => {
    const unlocked = await optionsRef.current.transport.unlockAudio();
    if (unlocked) applyPlayback();
    return unlocked;
  }, [applyPlayback]);

  return {
    ...view,
    audioBlocked: options.transport.audioBlocked,
    canChat: view.connected && view.selfCapabilities?.canChat === true,
    canRetryMap: mapSyncPhase === 'failed' && view.serverState?.map !== undefined,
    hostMapLoading,
    mapReady: mapSyncPhase === 'ready',
    clearMap,
    muteParticipant,
    pause: () => setPlaybackState(WatchPartyPlaybackState.PAUSED),
    retryMap,
    sendChatMessage,
    setMap,
    setViewerSettings,
    start: () => setPlaybackState(WatchPartyPlaybackState.PLAYING),
    stop: () => setPlaybackState(WatchPartyPlaybackState.STOPPED),
    unlockAudio,
    unmuteParticipant,
  };
}

export type WatchPartyExperience = ReturnType<typeof useWatchPartyExperience>;
