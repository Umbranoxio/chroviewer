import { useEffect, useRef, useState } from 'react';

import { Check, Copy } from 'lucide-react';
import { useTranslations } from 'use-intl';

import type { ShareSettingsCategory } from '../../core/share-link';
import { useTransportTime, type TransportTime } from '../viewer/use-song-transport';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

interface SharePanelProps {
  time: TransportTime;
  urlAt: (seconds: number) => string | null;
  categories: ShareSettingsCategory[];
  includeTimecode: boolean;
  onCategoriesChange: (categories: ShareSettingsCategory[]) => void;
  onCopy: (url: string) => Promise<boolean>;
  onIncludeTimecodeChange: (include: boolean) => void;
}

const shareCategories: ShareSettingsCategory[] = ['general', 'graphics', 'cosmetics', 'camera'];

export function SharePanel({
  time,
  urlAt,
  categories,
  includeTimecode,
  onCategoriesChange,
  onCopy,
  onIncludeTimecodeChange,
}: SharePanelProps) {
  const url = urlAt(useTransportTime(time));
  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef(0);
  const t = useTranslations('share');
  const tc = useTranslations('common');

  useEffect(() => {
    return () => {
      window.clearTimeout(copyTimeoutRef.current);
    };
  }, []);

  async function copy(targetUrl: string) {
    const success = await onCopy(targetUrl);
    window.clearTimeout(copyTimeoutRef.current);
    setCopied(success);
    if (!success) return;
    copyTimeoutRef.current = window.setTimeout(() => {
      setCopied(false);
    }, 1500);
  }

  return (
    <div className="grid gap-3">
      <div>
        <h2 className="text-sm font-semibold">{t('title')}</h2>
        <p className="text-muted-foreground mt-1 text-xs">{t('description')}</p>
      </div>
      {url === null ? (
        <p className="text-muted-foreground text-sm">{t('localFilesUnavailable')}</p>
      ) : (
        <>
          <label className="flex items-center justify-between gap-3 text-xs font-medium">
            {t('includeTimecode')}
            <Switch checked={includeTimecode} onCheckedChange={onIncludeTimecodeChange} />
          </label>
          <div className="grid gap-1.5">
            <span className="text-xs font-medium">{t('includeSettings')}</span>
            <ToggleGroup
              className="grid grid-cols-4"
              size="xs"
              multiple
              value={categories}
              aria-label={t('categoriesLabel')}
              onValueChange={(values) => {
                onCategoriesChange(shareCategories.filter((category) => values.includes(category)));
              }}
            >
              {shareCategories.map((category) => (
                <ToggleGroupItem key={category} value={category}>
                  {tc(category)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <Input
            readOnly
            value={url}
            onFocus={(event) => {
              event.currentTarget.select();
            }}
          />
          <Button
            size="sm"
            onClick={() => {
              void copy(url);
            }}
          >
            {copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
            <span
              key={copied ? 'copied' : 'copy'}
              className={copied ? 'animate-in fade-in-0 zoom-in-95 duration-200' : undefined}
            >
              {copied ? tc('copied') : t('copyLink')}
            </span>
          </Button>
        </>
      )}
    </div>
  );
}
