import type { MouseEventHandler } from 'react';

import { Settings, Share2 } from 'lucide-react';
import { useTranslations } from 'use-intl';

import type { ShareSettingsCategory } from '../../../core/share-link';
import { SharePanel } from '../../sharing/share-panel';
import type { TransportTime } from '../use-song-transport';
import { AboutDialog } from './about-dialog';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { cn } from '@/lib/utils';

interface ViewerActionsProps {
  aboutOpen: boolean;
  aboutTriggerVisible: boolean;
  chromeVisible: boolean;
  hasMap: boolean;
  shareEnabled?: boolean;
  settingsOpen: boolean;
  shareCategories: ShareSettingsCategory[];
  shareIncludeTimecode: boolean;
  shareOpen: boolean;
  shareUrlAt: (seconds: number) => string | null;
  time: TransportTime;
  onAboutOpenChange: (open: boolean) => void;
  onCopyShare: (url: string) => Promise<boolean>;
  onSettingsClick: MouseEventHandler<HTMLButtonElement>;
  onShareCategoriesChange: (categories: ShareSettingsCategory[]) => void;
  onShareIncludeTimecodeChange: (include: boolean) => void;
  onShareOpenChange: (open: boolean) => void;
}

export function ViewerActions({
  aboutOpen,
  aboutTriggerVisible,
  chromeVisible,
  hasMap,
  shareEnabled = true,
  settingsOpen,
  shareCategories,
  shareIncludeTimecode,
  shareOpen,
  shareUrlAt,
  time,
  onAboutOpenChange,
  onCopyShare,
  onSettingsClick,
  onShareCategoriesChange,
  onShareIncludeTimecodeChange,
  onShareOpenChange,
}: ViewerActionsProps) {
  const t = useTranslations('viewer');
  const tc = useTranslations('common');

  return (
    <nav
      className={cn(
        'fixed right-3 top-3 z-30 flex gap-1 rounded-lg border border-border bg-card/88 p-1 shadow-lg backdrop-blur-xl transition duration-200 max-sm:right-0 max-sm:top-0 max-sm:rounded-none',
        hasMap && 'max-sm:hidden',
        !chromeVisible && 'pointer-events-none -translate-y-2 opacity-0',
      )}
      aria-label={t('actions')}
    >
      {hasMap && shareEnabled && (
        <Popover open={shareOpen} onOpenChange={onShareOpenChange}>
          <PopoverTrigger
            render={
              <Button
                className="max-sm:hidden"
                variant="ghost"
                size="icon-sm"
                aria-label={tc('shareLink')}
                title={tc('shareLink')}
              />
            }
          >
            <Share2 />
          </PopoverTrigger>
          <PopoverContent>
            <SharePanel
              time={time}
              urlAt={shareUrlAt}
              categories={shareCategories}
              includeTimecode={shareIncludeTimecode}
              onCategoriesChange={onShareCategoriesChange}
              onCopy={onCopyShare}
              onIncludeTimecodeChange={onShareIncludeTimecodeChange}
            />
          </PopoverContent>
        </Popover>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={tc('settings')}
        title={tc('settings')}
        aria-expanded={settingsOpen}
        onClick={onSettingsClick}
      >
        <Settings />
      </Button>
      <AboutDialog open={aboutOpen} showTrigger={aboutTriggerVisible} onOpenChange={onAboutOpenChange} />
    </nav>
  );
}
