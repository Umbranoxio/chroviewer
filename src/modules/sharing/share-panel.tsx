import { useState } from 'react';

import { Result } from 'better-result';
import { Check, Copy, Share2 } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'use-intl';

import type { ShareSettingsCategory } from '../../core/share-link';
import { formatDuration } from '../../i18n/formats';
import { useClipboardCopy } from '../viewer/use-clipboard-copy';
import type { TransportTime } from '../viewer/use-song-transport';
import type { ViewerShare } from '../viewer/use-viewer-share';

import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupInput } from '@/components/ui/input-group';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const shareCategories: ShareSettingsCategory[] = ['camera', 'cosmetics', 'graphics', 'general'];

interface SharePanelProps {
  share: ViewerShare;
  time: TransportTime;
  onCopyError: () => void;
}

export function SharePanel({ share, time, onCopyError }: SharePanelProps) {
  const [seconds] = useState(time.get);
  const { copied, copy } = useClipboardCopy(onCopyError);
  const format = useFormatter();
  const locale = useLocale();
  const t = useTranslations('share');
  const tc = useTranslations('common');
  const url = share.urlAt(seconds);

  if (url === null) return <p className="text-muted-foreground text-sm">{t('localFilesUnavailable')}</p>;

  const canOpenShareSheet = 'share' in navigator && window.matchMedia('(pointer: coarse)').matches;

  return (
    <div className="flex flex-col gap-3">
      {share.previewUrl !== null && <LinkPreview key={share.previewUrl} src={share.previewUrl} />}
      <InputGroup>
        <InputGroupInput
          readOnly
          tabIndex={-1}
          value={url}
          aria-label={tc('shareLink')}
          onFocus={(event) => {
            event.currentTarget.select();
          }}
        />
        <Button
          className="mr-1"
          size="xs"
          onClick={() => {
            void copy(url);
          }}
        >
          {copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
          {copied ? tc('copied') : t('copy')}
        </Button>
      </InputGroup>
      {canOpenShareSheet && (
        <Button
          variant="outline"
          onClick={() => {
            void Result.tryPromise(() => navigator.share({ url }));
          }}
        >
          <Share2 data-icon="inline-start" />
          {t('shareVia')}
        </Button>
      )}
      {share.supportsTime && seconds > 0 && (
        <label className="flex items-center justify-between gap-3 text-sm">
          {t('startAt', { time: formatDuration(seconds, locale) })}
          <Switch checked={share.includeTimecode} onCheckedChange={share.setIncludeTimecode} />
        </label>
      )}
      {share.supportsTime && share.playbackRate !== 1 && (
        <label className="flex items-center justify-between gap-3 text-sm">
          {t('playAt', { speed: format.number(share.playbackRate, 'decimal') })}
          <Switch checked={share.includeSpeed} onCheckedChange={share.setIncludeSpeed} />
        </label>
      )}
      {share.supportsSettings && (
        <div className="flex flex-col gap-2">
          <span className="text-sm">{t('includeSettings')}</span>
          <ToggleGroup<ShareSettingsCategory>
            className="grid grid-cols-4"
            variant="chips"
            size="xs"
            multiple
            value={share.categories}
            aria-label={t('includeSettings')}
            onValueChange={share.setCategories}
          >
            {shareCategories.map((category) => (
              <ToggleGroupItem key={category} value={category}>
                {tc(category)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      )}
    </div>
  );
}

function LinkPreview({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  const t = useTranslations('share');
  if (failed) return null;
  return (
    <img
      className="bg-muted aspect-40/21 w-full rounded-md object-cover"
      src={src}
      alt={t('preview')}
      onError={() => {
        setFailed(true);
      }}
    />
  );
}
