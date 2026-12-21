import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';

import { ArrowDown, SendHorizontal } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { LiveChatMessageKind, type LiveChatMessage } from './generated/proto/scoresaber/live/v1/chat_pb';
import { LiveChatMessageRow } from './live-chat-message';
import { chatMessageKey } from './live-chat-state';
import type { ChatExperience } from './live-types';

import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group';

import { cn } from '@/lib/utils';

const messageLimit = 500;
const bottomThreshold = 48;
const groupWindowMs = 5 * 60 * 1000;

interface LiveChatProps {
  chat: ChatExperience;
  disabledPrompt: ReactNode;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  open: boolean;
  renderMessageActions?: (message: LiveChatMessage) => ReactNode;
}

export function LiveChat({ chat, disabledPrompt, inputRef, open, renderMessageActions }: LiveChatProps) {
  const t = useTranslations('live');
  const [draft, setDraft] = useState('');
  const [newMessageCount, setNewMessageCount] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pinnedToBottomRef = useRef(true);
  const transcriptRef = useRef<{ count: number; latestKey: string } | null>(null);
  const characters = Array.from(draft).length;

  const rows = useMemo(
    () =>
      chat.messages.map((message, index) => {
        const previous = chat.messages[index - 1];
        const grouped =
          previous?.kind === LiveChatMessageKind.CHAT &&
          message.kind === LiveChatMessageKind.CHAT &&
          previous.senderPlayerId === message.senderPlayerId &&
          previous.senderDisplayName === message.senderDisplayName &&
          message.createdAtUnixMs - previous.createdAtUnixMs <= BigInt(groupWindowMs);
        return { message, grouped };
      }),
    [chat.messages],
  );

  function scrollToLatest(behavior: ScrollBehavior = 'smooth') {
    const viewport = viewportRef.current;
    if (viewport === null) return;
    viewport.scrollTo({ top: viewport.scrollHeight, behavior });
    pinnedToBottomRef.current = true;
    setNewMessageCount(0);
  }

  useLayoutEffect(() => {
    if (open && pinnedToBottomRef.current) scrollToLatest('auto');
  }, [open]);

  useLayoutEffect(() => {
    const nextCount = chat.messages.length;
    const latest = chat.messages.at(-1);
    const latestKey = latest === undefined ? '' : chatMessageKey(latest);
    const previous = transcriptRef.current;
    transcriptRef.current = { count: nextCount, latestKey };
    if (previous === null || previous.count === 0) {
      scrollToLatest('auto');
      return;
    }
    const added =
      latestKey !== previous.latestKey && nextCount >= previous.count ? Math.max(1, nextCount - previous.count) : 0;
    if (added === 0) return;
    if (pinnedToBottomRef.current) scrollToLatest('smooth');
    else setNewMessageCount((current) => current + added);
  }, [chat.messages]);

  function sendDraft() {
    if (characters === 0 || characters > messageLimit || !chat.sendChatMessage(draft)) return;
    setDraft('');
    requestAnimationFrame(() => {
      scrollToLatest('smooth');
      inputRef.current?.focus();
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    sendDraft();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={viewportRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3"
        onScroll={(event) => {
          const viewport = event.currentTarget;
          const atBottom = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= bottomThreshold;
          pinnedToBottomRef.current = atBottom;
          if (atBottom) setNewMessageCount(0);
        }}
        aria-label={t('chat.transcript')}
        role="log"
        aria-live="polite"
      >
        {rows.length === 0 ? (
          <p className="text-muted-foreground flex h-full items-center justify-center text-sm">{t('chat.empty')}</p>
        ) : (
          rows.map(({ message, grouped }) => (
            <LiveChatMessageRow
              key={chatMessageKey(message)}
              actions={renderMessageActions?.(message)}
              message={message}
              grouped={grouped}
              pending={chat.pendingChatMessageIds.includes(message.messageId)}
            />
          ))
        )}
      </div>

      <div className="relative shrink-0 px-3 pb-3">
        {newMessageCount > 0 && (
          <Button
            size="sm"
            radius="full"
            elevation="lg"
            className="absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2"
            onClick={() => {
              scrollToLatest();
            }}
          >
            <ArrowDown data-icon="inline-start" />
            {t('chat.newMessages', { count: newMessageCount })}
          </Button>
        )}
        {chat.canChat ? (
          <InputGroup variant="composer">
            <InputGroupTextarea
              ref={inputRef}
              rows={1}
              size="lg"
              value={draft}
              placeholder={t('chat.placeholder')}
              aria-label={t('chat.message')}
              className="max-h-28"
              onChange={(event) => {
                setDraft(Array.from(event.currentTarget.value).slice(0, messageLimit).join(''));
              }}
              onKeyDown={handleKeyDown}
            />
            {characters >= 450 && (
              <span
                className={cn(
                  'text-2xs self-center tabular-nums',
                  characters >= messageLimit ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {characters}/{messageLimit}
              </span>
            )}
            <InputGroupButton
              className="mb-1"
              aria-label={t('chat.send')}
              title={t('chat.hint')}
              disabled={characters === 0}
              onClick={sendDraft}
            >
              <SendHorizontal />
            </InputGroupButton>
          </InputGroup>
        ) : (
          <p className="text-muted-foreground bg-muted/50 rounded-lg px-3 py-2.5 text-center text-sm">
            {disabledPrompt}
          </p>
        )}
        {chat.chatError && (
          <p className="text-destructive mt-1.5 px-1 text-xs" role="alert">
            {t('chat.sendFailed')}
          </p>
        )}
      </div>
    </div>
  );
}
