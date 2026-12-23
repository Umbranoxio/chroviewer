import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';

import { Result } from 'better-result';

import type { LiveChatMessage } from './generated/proto/scoresaber/live/v1/chat_pb';
import { LudusPlayState } from './generated/proto/scoresaber/live/v1/common_pb';
import type { ReplayStreamPacket } from './generated/proto/scoresaber/live/v1/replay_stream_pb';
import type { LiveMatchRoomState, LiveRoomStreamSnapshot } from './generated/proto/scoresaber/live/v1/room_state_pb';
import { fetchLiveBrowserSession } from './live-browser-session';
import { dropPendingChatMessages, mergeChatSnapshot, retainedChatMessages, upsertChatMessage } from './live-chat-state';
import { tickLivePlayback } from './live-playback';
import { createLiveReplay, liveMapHash } from './live-replay';
import { applyLiveReplayChunk, applyLiveReplayEnd, applyLiveReplayStates } from './live-replay-stream';
import {
  acceptLiveReplayPacket,
  applyLivePlaybackBuffer,
  createLiveRuntime,
  detachAndCloseSocket,
  initialLiveState,
  maxBufferedPackets,
  reconnectDelayFor,
  replayPacketTargetsPlayer,
  resetLiveStream,
  sendSocketBytes,
  type LiveConnectionState,
  type LiveRuntime,
} from './live-runtime';
import type { LiveExperienceOptions, LiveExperienceState, LiveStatus, LiveTarget } from './live-types';
import {
  decodeLudusEnvelope,
  encodeConnectEnvelope,
  encodeFollowRoomEnvelope,
  encodeHeartbeatEnvelope,
  ludusWebSocketUrl,
} from './ludus-protocol';

export function useLiveConnection(
  target: LiveTarget | null,
  optionsRef: RefObject<LiveExperienceOptions>,
  runtimeRef: RefObject<LiveRuntime | null>,
  setState: Dispatch<SetStateAction<LiveExperienceState>>,
) {
  useEffect(() => {
    if (target === null) {
      runtimeRef.current = null;
      setState(initialLiveState);
      return;
    }
    const activeTarget = target;

    let disposed = false;
    const runtime = createLiveRuntime(activeTarget);
    runtimeRef.current = runtime;
    setState(initialLiveState);

    const playbackActions = {
      pause: pausePlayback,
      resume: resumePlayback,
      seek: (time: number) => {
        optionsRef.current.transport.seek(Math.max(0, time));
      },
      updateStatus: updateConnectionState,
    };

    void connect();
    const playbackId = window.setInterval(tickPlayback, 100);
    return () => {
      disposed = true;
      window.clearInterval(playbackId);
      closeConnection();
      pausePlayback();
      if (runtimeRef.current === runtime) runtimeRef.current = null;
    };

    async function connect() {
      if (runtimeRef.current !== runtime) return;
      runtime.connection = { phase: 'connecting', socket: null };
      updateConnectionState(runtime.reconnectAttempt === 0 ? 'connecting' : 'reconnecting');
      const browserSession = await fetchLiveBrowserSession(activeTarget);
      if (disposed) return;
      const socketResult = Result.try(() => new WebSocket(runtime.websocketUrl));
      if (socketResult.isErr()) {
        scheduleReconnect();
        return;
      }
      const socket = socketResult.value;
      socket.binaryType = 'arraybuffer';
      runtime.connection = { phase: 'connecting', socket };
      const playerId = activeTarget.watcherPlayerId ?? browserSession?.playerId;
      const authToken = activeTarget.authToken ?? browserSession?.authToken;
      runtime.sessionPlayerId = playerId ?? '';
      socket.onopen = () => {
        if (disposed || activeSocket(runtime.connection) !== socket) return;
        runtime.reconnectAttempt = 0;
        sendSocketBytes(
          socket,
          encodeConnectEnvelope(
            { authToken, playerId, tournamentId: activeTarget.tournamentId },
            runtime.outgoingSequence++,
          ),
        );
        updateConnectionState('connecting');
      };
      socket.onmessage = (event: MessageEvent<ArrayBuffer>) => {
        if (!disposed && activeSocket(runtime.connection) === socket) handleEnvelope(event.data);
      };
      socket.onerror = () => {
        if (!disposed && activeSocket(runtime.connection) === socket) updateConnectionState('reconnecting');
      };
      socket.onclose = () => {
        if (disposed || activeSocket(runtime.connection) !== socket) return;
        scheduleReconnect();
      };
    }

    function closeConnection() {
      const connection = runtime.connection;
      runtime.connection = { phase: 'idle' };
      if (connection.phase === 'reconnecting') {
        window.clearTimeout(connection.timerId);
      } else if (connection.phase === 'connected') {
        window.clearTimeout(connection.heartbeatId);
        detachAndCloseSocket(connection.socket);
      } else if (connection.phase === 'connecting') {
        detachAndCloseSocket(connection.socket);
      }
    }

    function scheduleReconnect(delayOverride?: number) {
      if (disposed || runtime.connection.phase === 'reconnecting') return;
      failPendingChatMessages();
      closeConnection();
      const delay = delayOverride ?? reconnectDelayFor(runtime.reconnectAttempt++);
      updateConnectionState('reconnecting');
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
            const sent = sendSocketBytes(
              connection.socket,
              encodeHeartbeatEnvelope(
                runtime.lastReceivedSequence,
                runtime.outgoingSequence++,
                connection.connectionId,
              ),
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

    function updateConnectionState(status: LiveStatus) {
      const connection = runtime.connection;
      const canChat =
        connection.phase === 'connected' &&
        connection.socket.readyState === WebSocket.OPEN &&
        connection.connectionId !== '' &&
        runtime.sessionPlayerId !== '' &&
        runtime.targetMatchId !== '';
      setState((current) =>
        current.status === status && current.canChat === canChat ? current : { ...current, canChat, status },
      );
    }

    function handleEnvelope(bytes: ArrayBuffer) {
      const decoded = decodeLudusEnvelope(bytes);
      if (decoded.isErr()) return;
      const envelope = decoded.value;
      if (envelope.sequence > runtime.lastReceivedSequence) runtime.lastReceivedSequence = envelope.sequence;
      const body = envelope.body;
      switch (body.case) {
        case 'connectAccepted': {
          const socket = activeSocket(runtime.connection);
          if (socket === null) break;
          if (runtime.connection.phase === 'connected') window.clearTimeout(runtime.connection.heartbeatId);
          runtime.connection = {
            phase: 'connected',
            socket,
            connectionId: body.value.connectionId || envelope.connectionId,
            followed: false,
            heartbeatId: 0,
          };
          runtime.heartbeatIntervalMs = body.value.heartbeatIntervalMs || 5000;
          runtime.reconnectAttempt = 0;
          scheduleHeartbeat();
          sendFollowRequest();
          break;
        }
        case 'roomSnapshot': {
          const room = body.value.rooms.find(isTargetRoom);
          if (room === undefined) targetUnavailable();
          else applyRoomState(room);
          break;
        }
        case 'streamSnapshot': {
          const room = body.value.rooms.find((candidate) => isTargetRoom(candidate.room));
          if (room === undefined) targetUnavailable();
          else applyStreamRoom(room);
          break;
        }
        case 'replayPacket':
          applyReplayPacket(body.value);
          break;
        case 'chatMessage':
          addChatMessage(body.value);
          break;
        case 'chatSnapshot':
          if (body.value.matchId !== runtime.targetMatchId) break;
          setState((current) => ({
            ...current,
            messages: mergeChatSnapshot(current.messages, body.value.messages, runtime.pendingChatMessageIds),
          }));
          break;
        case 'roomContextUpdated':
          updateConnectionState('waiting');
          break;
        case 'reconnectRequested':
          runtime.websocketUrl = ludusWebSocketUrl(body.value.websocketUrl);
          scheduleReconnect(body.value.retryAfterMs);
          break;
        case 'error': {
          const failedChatMessageId = runtime.pendingChatMessageIds.shift();
          setState((current) => ({
            ...current,
            chatError: current.chatError || failedChatMessageId !== undefined,
            messages:
              failedChatMessageId === undefined
                ? current.messages
                : current.messages.filter((message) => message.messageId !== failedChatMessageId),
            pendingChatMessageIds: [...runtime.pendingChatMessageIds],
            status: body.value.retryable ? current.status : 'error',
          }));
          break;
        }
      }
    }

    function sendFollowRequest() {
      const connection = runtime.connection;
      if (
        connection.phase !== 'connected' ||
        connection.followed ||
        connection.connectionId === '' ||
        runtime.targetMatchId === ''
      ) {
        return;
      }
      const sent = sendSocketBytes(
        connection.socket,
        encodeFollowRoomEnvelope(
          runtime.targetMatchId,
          activeTarget.playerId,
          runtime.outgoingSequence++,
          connection.connectionId,
        ),
      );
      if (!sent) {
        scheduleReconnect();
        return;
      }
      connection.followed = true;
      updateConnectionState('waiting');
    }

    function learnTargetMatch(room: LiveMatchRoomState) {
      if (activeTarget.roomId === undefined || room.roomId !== activeTarget.roomId || room.matchId === '') return;
      if (runtime.targetMatchId === room.matchId) return;
      runtime.targetMatchId = room.matchId;
      if (runtime.connection.phase === 'connected') runtime.connection.followed = false;
      runtime.pendingChatMessageIds = [];
      setState((current) => ({ ...current, chatError: false, messages: [], pendingChatMessageIds: [] }));
      sendFollowRequest();
    }

    function isTargetRoom(room: LiveMatchRoomState | undefined) {
      if (room === undefined) return false;
      if (activeTarget.roomId !== undefined && room.roomId === activeTarget.roomId) return true;
      return runtime.targetMatchId !== '' && room.matchId === runtime.targetMatchId;
    }

    function applyRoomState(room: LiveMatchRoomState) {
      learnTargetMatch(room);
      const player = room.playerStates.find((candidate) => candidate.playerId === activeTarget.playerId);
      const playState = player?.playState ?? LudusPlayState.UNSPECIFIED;
      const viewerCount = room.viewers.length || room.viewerCount;
      setState((current) =>
        current.playState === playState && current.viewerCount === viewerCount
          ? current
          : { ...current, playState, viewerCount },
      );
      const present = player !== undefined || room.playerIds.includes(activeTarget.playerId);
      if (!present) {
        runtime.streamEnding = true;
        pausePlayback();
        updateConnectionState('waiting');
      } else if (runtime.replay === null && player?.playState === LudusPlayState.PAUSED) {
        updateConnectionState('paused');
      } else if (runtime.replay === null) {
        updateConnectionState('waiting');
      }
    }

    function applyStreamRoom(room: LiveRoomStreamSnapshot) {
      if (room.room !== undefined) applyRoomState(room.room);
      applyLivePlaybackBuffer(runtime, room.playbackBuffer);
      for (const packet of room.replayPackets) applyReplayPacket(packet, true);
      applyLiveReplayStates(runtime, room.replayStates, activeTarget.playerId, () => {
        optionsRef.current.appendReplayNoteEvents([]);
      });
      tickPlayback();
    }

    function applyReplayPacket(packet: ReplayStreamPacket, deferPlaybackAttempt = false) {
      if (!replayPacketTargetsPlayer(packet, activeTarget.playerId)) return;
      if (packet.body.case === 'start') {
        beginReplayStream(packet);
        return;
      }
      if (packet.body.case === 'chunk') {
        if (runtime.replay === null) {
          runtime.bufferedPackets.push(packet);
          if (runtime.bufferedPackets.length > maxBufferedPackets) {
            runtime.bufferedPackets.splice(0, runtime.bufferedPackets.length - maxBufferedPackets);
          }
          return;
        }
        if (acceptLiveReplayPacket(runtime, packet)) {
          applyLiveReplayChunk(
            runtime,
            packet.body.value,
            optionsRef.current.appendReplayNoteEvents,
            optionsRef.current.appendReplayHeightEvents,
          );
          if (!deferPlaybackAttempt) tickPlayback();
        }
        return;
      }
      if (packet.body.case === 'end') {
        if (applyLiveReplayEnd(runtime, packet) === 'waiting') {
          pausePlayback();
          updateConnectionState('waiting');
        }
        if (!deferPlaybackAttempt) tickPlayback();
      }
    }

    function beginReplayStream(packet: ReplayStreamPacket) {
      const start = packet.body.case === 'start' ? packet.body.value : undefined;
      if (start === undefined || !replayPacketTargetsPlayer(packet, activeTarget.playerId)) return;
      if (runtime.replay !== null && runtime.currentStreamId === packet.streamId) return;
      const buffered = runtime.bufferedPackets;
      resetLiveStream(runtime);
      runtime.currentStreamId = packet.streamId;
      const replay = createLiveReplay(start);
      runtime.replay = replay;
      runtime.playbackRate = replay.metadata.songSpeed && replay.metadata.songSpeed > 0 ? replay.metadata.songSpeed : 1;
      const hash = liveMapHash(start);
      if (!/^[0-9A-F]{40}$/.test(hash)) {
        updateConnectionState('error');
        return;
      }
      updateConnectionState(optionsRef.current.hasLiveMap(hash) ? 'buffering' : 'loading');
      void loadReplayMap();
      for (const queued of buffered) {
        if (queued.streamId === packet.streamId && queued.body.case === 'chunk') applyReplayPacket(queued, true);
      }
      runtime.bufferedPackets = [];

      async function loadReplayMap() {
        const result = await optionsRef.current.loadLiveReplay(hash, replay, activeTarget.playerId);
        if (disposed || runtime.replay !== replay) return;
        if (result.isErr()) {
          updateConnectionState('error');
          return;
        }
        runtime.mapLoaded = true;
        runtime.playbackAttemptPending = true;
        updateConnectionState('buffering');
        tickPlayback();
      }
    }

    function addChatMessage(message: LiveChatMessage) {
      if (message.matchId !== runtime.targetMatchId) return;
      const acceptedPending = runtime.pendingChatMessageIds.includes(message.messageId);
      runtime.pendingChatMessageIds = runtime.pendingChatMessageIds.filter(
        (messageId) => messageId !== message.messageId,
      );
      setState((current) => ({
        ...current,
        chatError: acceptedPending ? false : current.chatError,
        messages: upsertChatMessage(
          current.messages,
          message,
          retainedChatMessages + runtime.pendingChatMessageIds.length,
        ),
        pendingChatMessageIds: [...runtime.pendingChatMessageIds],
      }));
    }

    function failPendingChatMessages() {
      if (runtime.pendingChatMessageIds.length === 0) return;
      const pending = runtime.pendingChatMessageIds;
      runtime.pendingChatMessageIds = [];
      setState((current) => ({
        ...current,
        chatError: true,
        messages: dropPendingChatMessages(current.messages, pending),
        pendingChatMessageIds: [],
      }));
    }

    function targetUnavailable() {
      setState((current) => ({ ...current, playState: LudusPlayState.UNSPECIFIED, viewerCount: null }));
      updateConnectionState('waiting');
    }

    function pausePlayback() {
      const transport = optionsRef.current.transport;
      if (transport.clockRef.current?.isPlaying()) transport.togglePlay();
    }

    function resumePlayback() {
      const transport = optionsRef.current.transport;
      const clock = transport.clockRef.current;
      if (clock === null) return false;
      if (clock.audioBlocked()) {
        setState((current) => ({ ...current, audioBlocked: true }));
      }
      if (!clock.isPlaying()) transport.togglePlay();
      return clock.isPlaying();
    }

    function tickPlayback() {
      const transport = optionsRef.current.transport;
      tickLivePlayback(runtime, transport.clockRef.current, optionsRef.current.selectedKey, playbackActions);
    }
  }, [
    target?.authToken,
    target?.matchId,
    target?.playerId,
    target?.roomId,
    target?.tournamentId,
    target?.watcherPlayerId,
  ]);
}

function activeSocket(connection: LiveConnectionState) {
  return connection.phase === 'connecting' || connection.phase === 'connected' ? connection.socket : null;
}
