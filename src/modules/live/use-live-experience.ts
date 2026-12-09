import { useCallback, useEffect, useRef, useState } from 'react';

import { useQuery } from '@tanstack/react-query';

import { scoreSaberPlayerQueryOptions } from '../../sources/scoresaber/queries';
import { createOptimisticChatMessage, retainedChatMessages, upsertChatMessage } from './live-chat-state';
import { initialLiveState, sendSocketBytes, type LiveRuntime } from './live-runtime';
import type { LiveExperienceOptions, LiveExperienceState } from './live-types';
import { encodeChatEnvelope } from './ludus-protocol';
import { useLiveConnection } from './use-live-connection';

export function useLiveExperience(options: LiveExperienceOptions) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const runtimeRef = useRef<LiveRuntime | null>(null);
  const [state, setState] = useState<LiveExperienceState>(initialLiveState);
  const playerId = options.target?.playerId;
  const playerQuery = useQuery(scoreSaberPlayerQueryOptions(playerId));

  const unlockAudio = useCallback(async () => {
    const runtime = runtimeRef.current;
    const transport = optionsRef.current.transport;
    const clock = transport.clockRef.current;
    if (runtime === null || clock === null) return false;
    const unlocked = await clock.unlockAudio();
    if (!unlocked) return false;
    if (runtime.streamPaused) {
      setState((current) => ({ ...current, audioBlocked: false, status: 'paused' }));
      return true;
    }
    if (!clock.isPlaying()) transport.togglePlay();
    setState((current) => ({ ...current, audioBlocked: false, status: 'watching' }));
    return true;
  }, []);

  const sendChatMessage = useCallback((text: string) => {
    const runtime = runtimeRef.current;
    const connection = runtime?.connection;
    const message = text.trim();
    if (
      runtime === null ||
      connection?.phase !== 'connected' ||
      connection.connectionId === '' ||
      runtime.targetMatchId === '' ||
      message === ''
    ) {
      return false;
    }
    const messageId = crypto.randomUUID();
    const sent = sendSocketBytes(
      connection.socket,
      encodeChatEnvelope(
        runtime.targetMatchId,
        message,
        runtime.outgoingSequence++,
        connection.connectionId,
        messageId,
      ),
    );
    if (!sent) return false;
    runtime.pendingChatMessageIds.push(messageId);
    setState((current) => ({
      ...current,
      chatError: false,
      messages: upsertChatMessage(
        current.messages,
        createOptimisticChatMessage({
          lastSequence: current.messages.at(-1)?.roomSequence ?? 0n,
          matchId: runtime.targetMatchId,
          messageId,
          senderConnectionId: connection.connectionId,
          senderPlayerId: runtime.sessionPlayerId,
          text: message,
        }),
        retainedChatMessages + runtime.pendingChatMessageIds.length,
      ),
      pendingChatMessageIds: [...runtime.pendingChatMessageIds],
    }));
    return true;
  }, []);

  useEffect(() => {
    if (!state.audioBlocked) return;
    const unlock = () => {
      void unlockAudio();
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }, [state.audioBlocked, unlockAudio]);

  useLiveConnection(options.target, optionsRef, runtimeRef, setState);

  let player = playerQuery.data ?? null;
  if (player === null && playerId !== undefined && playerQuery.isError) {
    player = { id: playerId, name: playerId, avatar: '', country: '' };
  }
  return { ...state, player, sendChatMessage, unlockAudio };
}
