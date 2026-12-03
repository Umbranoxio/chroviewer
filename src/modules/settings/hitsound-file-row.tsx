import { Trash2, Upload } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { clearCustomHitsound, saveCustomHitsound, type HitsoundSlot } from '../../core/hitsound-storage';
import { SettingsRow } from './components/settings-layout';

import { Button } from '@/components/ui/button';

interface HitsoundFileRowProps {
  kind: HitsoundSlot;
  title: string;
  value: string | null;
  onChange: (value: string | null) => void;
}

export function HitsoundFileRow({ kind, title, value, onChange }: HitsoundFileRowProps) {
  const t = useTranslations('settings.general');
  const fileName = value?.split('?')[0];

  return (
    <SettingsRow
      title={title}
      description={fileName ?? t('noHitsoundFile')}
      control={
        fileName === undefined ? (
          <Button asChild variant="outline" size="sm">
            <label>
              <Upload />
              {t('chooseHitsoundFile')}
              <input
                type="file"
                accept="audio/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  if (file === undefined) return;
                  void saveCustomHitsound(kind, file).then((result) => {
                    if (result.isOk()) onChange(`${file.name}?${Date.now()}`);
                    else console.error(result.error);
                  });
                }}
              />
            </label>
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('removeHitsoundFile', { file: fileName })}
            title={t('removeHitsoundFile', { file: fileName })}
            onClick={() => {
              void clearCustomHitsound(kind).then((result) => {
                if (result.isOk()) onChange(null);
                else console.error(result.error);
              });
            }}
          >
            <Trash2 className="text-destructive" />
          </Button>
        )
      }
    />
  );
}
