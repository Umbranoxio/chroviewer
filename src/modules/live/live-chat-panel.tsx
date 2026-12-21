import type { RefObject } from 'react';

import { useTranslations } from 'use-intl';

import { LiveChat } from './live-chat';
import type { LiveExperience } from './live-types';

interface LiveChatPanelProps {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  live: LiveExperience;
  open: boolean;
  playerId: string;
}

export function LiveChatPanel({ inputRef, live, open, playerId }: LiveChatPanelProps) {
  const t = useTranslations('live');
  const disabledPrompt =
    window.location.hostname === 'chroviewer.com'
      ? t.rich('chat.watch', {
          scoresaber: (chunks) => (
            <a
              className="text-primary underline underline-offset-2"
              href={`https://watch.scoresaber.com/?${new URLSearchParams({ playerId }).toString()}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {chunks}
            </a>
          ),
        })
      : t('chat.signIn');

  return <LiveChat chat={live} disabledPrompt={disabledPrompt} inputRef={inputRef} open={open} />;
}
