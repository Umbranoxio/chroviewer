import type { LiveChatMessage } from './generated/proto/scoresaber/live/v1/chat_pb';
import { useChatSender } from './live-chat-message';
import { chatMessageKey } from './live-chat-state';

import { cn, type CssVars } from '@/lib/utils';

const visibleMessages = 4;

export function ChatPopups({ messages, className }: { messages: LiveChatMessage[]; className?: string }) {
  return (
    <div
      className={cn(
        'pointer-events-none absolute bottom-36 left-5 z-30 flex w-80 max-w-[calc(100%-2.5rem)] flex-col items-start gap-1.5 @max-2xl/stage:left-3',
        className,
      )}
    >
      {messages.slice(-visibleMessages).map((message) => (
        <ChatPopup key={chatMessageKey(message)} message={message} />
      ))}
    </div>
  );
}

function ChatPopup({ message }: { message: LiveChatMessage }) {
  const { hue, name, playerId } = useChatSender(message);
  const senderStyle: CssVars<'--sender-hue'> = { '--sender-hue': hue };
  return (
    <p className="animate-out fade-out fill-mode-forwards line-clamp-2 rounded-lg bg-black/70 px-2.5 py-1.5 text-sm leading-5 break-words delay-7000 duration-700">
      {playerId !== undefined && (
        <span className="text-sender mr-1.5 font-semibold" style={senderStyle}>
          {name}
        </span>
      )}
      {message.text}
    </p>
  );
}
