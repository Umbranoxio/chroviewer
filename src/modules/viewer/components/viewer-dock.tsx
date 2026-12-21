import type { ReactNode } from 'react';

import { X } from 'lucide-react';
import { useTranslations } from 'use-intl';

import type { DockPanel } from '../viewer-types';

import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

import { cn } from '@/lib/utils';

interface ViewerDockProps {
  chat: ReactNode;
  panel: DockPanel | null;
  settings: ReactNode;
  onPanelChange: (panel: DockPanel | null) => void;
}

export function ViewerDock({ chat, panel, settings, onPanelChange }: ViewerDockProps) {
  const t = useTranslations('viewer.dock');
  const tc = useTranslations('common');

  return (
    <aside
      hidden={panel === null}
      aria-label={panel === 'chat' ? t('chat') : tc('settings')}
      className={cn(
        'bg-background z-40 flex w-96 shrink-0 flex-col border-l max-sm:w-full max-sm:rounded-t-xl max-sm:border-t max-sm:border-l-0 max-sm:pb-safe-bottom',
        'animate-in fade-in slide-in-from-right-4 duration-200 max-sm:slide-in-from-right-0 max-sm:slide-in-from-bottom-4',
        panel === 'settings'
          ? 'max-sm:h-[calc((100dvh-var(--keyboard-inset))*0.6)]'
          : 'max-sm:h-[calc((100dvh-var(--keyboard-inset))*0.46)]',
      )}
    >
      <header className="flex h-13 shrink-0 items-center justify-between pr-2 pl-4">
        {chat === null ? (
          <h2 className="text-sm font-semibold">{tc('settings')}</h2>
        ) : (
          <ToggleGroup<DockPanel>
            variant="segmented"
            size="sm"
            value={panel === null ? [] : [panel]}
            aria-label={t('label')}
            onValueChange={([next]) => {
              if (next !== undefined) onPanelChange(next);
            }}
          >
            <ToggleGroupItem value="chat">{t('chat')}</ToggleGroupItem>
            <ToggleGroupItem value="settings">{tc('settings')}</ToggleGroupItem>
          </ToggleGroup>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={tc('close')}
          title={tc('close')}
          onClick={() => {
            onPanelChange(null);
          }}
        >
          <X />
        </Button>
      </header>
      {chat !== null && (
        <div hidden={panel !== 'chat'} className="flex min-h-0 flex-1 flex-col">
          {chat}
        </div>
      )}
      {panel === 'settings' && settings}
    </aside>
  );
}
