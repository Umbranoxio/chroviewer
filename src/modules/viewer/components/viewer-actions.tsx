import type { ReactNode } from 'react';

import { Maximize, MessageCircle, Minimize, Settings, Share2 } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { toggleFullscreen, useFullscreen } from '../fullscreen';
import type { DockPanel, ViewerPanel } from '../viewer-types';
import { AboutDialog } from './about-dialog';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { cn } from '@/lib/utils';

interface ViewerActionsProps {
  aboutTriggerVisible: boolean;
  className?: string;
  dockPanel: DockPanel | null;
  hasChat: boolean;
  panel: ViewerPanel;
  sharePanel: ReactNode;
  unreadMessages: number;
  visible: boolean;
  onPanelChange: (panel: ViewerPanel) => void;
  onToggleDock: (panel: DockPanel) => void;
}

export function ViewerActions({
  aboutTriggerVisible,
  className,
  dockPanel,
  hasChat,
  panel,
  sharePanel,
  unreadMessages,
  visible,
  onPanelChange,
  onToggleDock,
}: ViewerActionsProps) {
  const t = useTranslations('viewer');
  const tc = useTranslations('common');
  const fullscreen = useFullscreen();
  const fullscreenLabel = t(fullscreen ? 'exitFullscreen' : 'fullscreen');
  const chatLabel = t(dockPanel === 'chat' ? 'dock.closeChat' : 'dock.openChat');

  return (
    <nav
      className={cn(
        'absolute top-4.5 right-3 z-30 flex gap-0.5 transition duration-200 @max-2xl/stage:top-safe-top @max-2xl/stage:right-1.5',
        !visible && 'pointer-events-none -translate-y-2 opacity-0',
        className,
      )}
      aria-label={t('actions')}
    >
      {sharePanel !== null && (
        <Popover
          open={panel === 'share'}
          onOpenChange={(open) => {
            onPanelChange(open ? 'share' : null);
          }}
        >
          <PopoverTrigger
            render={<Button variant="stage" size="icon-sm" aria-label={tc('shareLink')} title={tc('shareLink')} />}
          >
            <Share2 />
          </PopoverTrigger>
          <PopoverContent className="w-80" size="compact">
            {sharePanel}
          </PopoverContent>
        </Popover>
      )}
      <AboutDialog
        open={panel === 'about'}
        showTrigger={aboutTriggerVisible}
        onOpenChange={(open) => {
          onPanelChange(open ? 'about' : null);
        }}
      />
      {document.fullscreenEnabled && (
        <Button
          variant="stage"
          size="icon-sm"
          aria-label={fullscreenLabel}
          title={fullscreenLabel}
          onClick={toggleFullscreen}
        >
          {fullscreen ? <Minimize /> : <Maximize />}
        </Button>
      )}
      {hasChat && (
        <Button
          className="relative"
          variant="stage"
          size="icon-sm"
          aria-label={unreadMessages > 0 ? t('dock.unread', { count: unreadMessages }) : chatLabel}
          title={chatLabel}
          aria-pressed={dockPanel === 'chat'}
          onClick={() => {
            onToggleDock('chat');
          }}
        >
          <MessageCircle />
          {unreadMessages > 0 && (
            <span className="bg-foreground text-background text-3xs absolute -top-0.5 -right-0.5 min-w-4 rounded-full px-1 text-center leading-4 font-semibold tabular-nums">
              {unreadMessages > 99 ? '99+' : unreadMessages}
            </span>
          )}
        </Button>
      )}
      <Button
        variant="stage"
        size="icon-sm"
        aria-label={tc('settings')}
        title={tc('settings')}
        aria-pressed={dockPanel === 'settings'}
        onClick={() => {
          onToggleDock('settings');
        }}
      >
        <Settings />
      </Button>
    </nav>
  );
}
