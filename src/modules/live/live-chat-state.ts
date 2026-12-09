import { create } from '@bufbuild/protobuf';

import {
  LiveChatMessageKind,
  LiveChatMessageSchema,
  type LiveChatMessage,
} from './generated/proto/scoresaber/live/v1/chat_pb';

export const retainedChatMessages = 100;

export function chatMessageKey(message: LiveChatMessage) {
  return message.messageId || `${message.matchId}:${String(message.roomSequence)}`;
}

export function uniqueChatMessages(messages: LiveChatMessage[], limit = retainedChatMessages) {
  const unique = new Map(messages.map((message) => [chatMessageKey(message), message]));
  return [...unique.values()].sort(compareChatMessages).slice(-limit);
}

export function upsertChatMessage(messages: LiveChatMessage[], message: LiveChatMessage, limit = retainedChatMessages) {
  const key = chatMessageKey(message);
  return uniqueChatMessages([...messages.filter((candidate) => chatMessageKey(candidate) !== key), message], limit);
}

export function mergeChatSnapshot(
  currentMessages: LiveChatMessage[],
  snapshotMessages: LiveChatMessage[],
  pendingIds: readonly string[],
) {
  return uniqueChatMessages(
    [...snapshotMessages, ...currentMessages.filter((message) => pendingIds.includes(message.messageId))],
    retainedChatMessages + pendingIds.length,
  );
}

export function dropPendingChatMessages(messages: LiveChatMessage[], pendingIds: readonly string[]) {
  const pending = new Set(pendingIds);
  return messages.filter((message) => !pending.has(message.messageId));
}

export function createOptimisticChatMessage(input: {
  lastSequence: bigint;
  matchId: string;
  messageId: string;
  senderConnectionId: string;
  senderDisplayName?: string;
  senderPlayerId: string;
  text: string;
}) {
  return create(LiveChatMessageSchema, {
    messageId: input.messageId,
    matchId: input.matchId,
    senderConnectionId: input.senderConnectionId,
    senderPlayerId: input.senderPlayerId,
    senderDisplayName: input.senderDisplayName ?? '',
    kind: LiveChatMessageKind.CHAT,
    text: input.text,
    createdAtUnixMs: BigInt(Date.now()),
    roomSequence: input.lastSequence + 1n,
  });
}

function compareChatMessages(left: LiveChatMessage, right: LiveChatMessage) {
  if (left.roomSequence < right.roomSequence) return -1;
  if (left.roomSequence > right.roomSequence) return 1;
  return 0;
}
