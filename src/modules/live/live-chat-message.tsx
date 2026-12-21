import { Fragment, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'use-intl';

import { scoreSaberPlayerQueryOptions } from '../../sources/scoresaber/queries';
import { LiveChatMessageKind, type LiveChatMessage } from './generated/proto/scoresaber/live/v1/chat_pb';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

import { cn, type CssVars } from '@/lib/utils';

const linkPattern = /https?:\/\/[^\s<>"']+/gi;

interface LiveChatMessageRowProps {
  actions?: ReactNode;
  grouped: boolean;
  message: LiveChatMessage;
  pending: boolean;
}

export function LiveChatMessageRow({ actions, message, grouped, pending }: LiveChatMessageRowProps) {
  const format = useFormatter();
  const t = useTranslations('live');
  const { hue, name, playerId, profile } = useChatSender(message);
  const senderStyle: CssVars<'--sender-hue'> = { '--sender-hue': hue };
  const createdAt = new Date(Number(message.createdAtUnixMs));
  const time = format.dateTime(createdAt, { hour: 'numeric', minute: '2-digit' });

  if (message.kind !== LiveChatMessageKind.CHAT) {
    return <p className="text-muted-foreground px-2 py-1.5 text-center text-xs break-words">{message.text}</p>;
  }

  return (
    <div
      className={cn(
        'group hover:bg-foreground/5 relative flex gap-2.5 rounded-md px-2 py-0.5',
        !grouped && 'mt-2 pt-1',
        pending && 'opacity-60',
      )}
    >
      <div className="w-8 shrink-0">
        {!grouped && (
          <Avatar>
            <AvatarImage src={profile?.avatar} alt="" loading="lazy" />
            <AvatarFallback>{Array.from(name)[0]?.toUpperCase()}</AvatarFallback>
          </Avatar>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {!grouped && (
          <div className="flex min-w-0 items-baseline gap-1.5 text-sm leading-5">
            {playerId === undefined ? (
              <span className="truncate font-semibold">{name}</span>
            ) : (
              <a
                className="text-sender truncate font-semibold underline-offset-2 hover:underline"
                style={senderStyle}
                href={`https://scoresaber.com/u/${playerId}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {name}
              </a>
            )}
            {profile?.rank !== undefined && (
              <span className="text-muted-foreground text-xs">
                {t('chat.rank', { rank: format.number(profile.rank, 'integer') })}
              </span>
            )}
          </div>
        )}
        <p className="text-foreground/90 text-sm leading-5 break-words whitespace-pre-wrap">{linkify(message.text)}</p>
      </div>
      <div className="bg-background absolute -top-1 right-1 flex items-center gap-1 rounded-md opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-data-popup-open:opacity-100">
        <time className="text-muted-foreground text-2xs px-1.5 leading-6" dateTime={createdAt.toISOString()}>
          {pending ? t('chat.sending') : time}
        </time>
        {actions}
      </div>
    </div>
  );
}

export function useChatSender(message: LiveChatMessage) {
  const t = useTranslations('live');
  const playerId =
    message.kind === LiveChatMessageKind.CHAT && /^\d+$/.test(message.senderPlayerId)
      ? message.senderPlayerId
      : undefined;
  const profile = useQuery(scoreSaberPlayerQueryOptions(playerId)).data;
  return {
    hue: senderHue(message.senderPlayerId),
    name: cleanName(profile?.name ?? message.senderDisplayName) || t('chat.unknown'),
    playerId,
    profile,
  };
}

function senderHue(playerId: string) {
  return String(Array.from(playerId).reduce((hash, character) => (hash * 31 + character.charCodeAt(0)) % 360, 0));
}

function cleanName(value: string) {
  return value
    .replace(/<[^>\r\n]{1,128}>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function linkify(text: string): ReactNode {
  const nodes: ReactNode[] = [];
  let index = 0;
  for (const match of text.matchAll(linkPattern)) {
    const start = match.index;
    if (start > index) nodes.push(<Fragment key={`text:${index}`}>{text.slice(index, start)}</Fragment>);
    const raw = match[0];
    const url = raw.replace(/[.,;:)\]}]+$/, '');
    nodes.push(
      <a
        key={`${start}:${url}`}
        className="text-primary decoration-primary/40 hover:decoration-primary underline underline-offset-2"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
      >
        {url}
      </a>,
    );
    if (url.length < raw.length) {
      nodes.push(<Fragment key={`punctuation:${start}`}>{raw.slice(url.length)}</Fragment>);
    }
    index = start + raw.length;
  }
  if (index < text.length) nodes.push(<Fragment key={`text:${index}`}>{text.slice(index)}</Fragment>);
  return nodes;
}
