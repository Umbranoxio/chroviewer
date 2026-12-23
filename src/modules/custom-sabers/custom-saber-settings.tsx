import { useRef, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Trash2, Upload } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { env } from '../../env';
import type { ModelSaberAsset } from '../../sources/beatmods/provider';
import { addModelSaber, removeSaber, saberLibraryQueryOptions, uploadSaber } from '../../sources/scoresaber/sabers';
import { SettingsRow } from '../settings/components/settings-layout';
import { SaberBrowserDialog } from './saber-browser-dialog';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const maxSaberBytes = 30 * 1024 * 1024;

interface CustomSaberSettingsProps {
  value: string;
  onChange: (saberId: string) => void;
}

export function CustomSaberSettings({ value, onChange }: CustomSaberSettingsProps) {
  const t = useTranslations('settings.customSabers');
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const library = useQuery(saberLibraryQueryOptions);
  const signedIn = library.data?.signedIn === true;
  const refresh = () => queryClient.invalidateQueries({ queryKey: saberLibraryQueryOptions.queryKey });

  const add = useMutation({
    mutationFn: async (source: File | ModelSaberAsset) => {
      if (!(source instanceof File)) return addModelSaber(source.id, signedIn);
      if (source.size > maxSaberBytes) throw new Error(t('tooLarge'));
      return uploadSaber(source, signedIn);
    },
    onSuccess: ({ saberId }) => {
      onChange(saberId);
    },
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: removeSaber,
    onSuccess: (_result, { saberId }) => {
      if (saberId === value) onChange('');
    },
    onSettled: refresh,
  });
  const busy = add.isPending || remove.isPending;
  const error = add.error ?? remove.error ?? library.error;
  const sabers = library.data?.sabers ?? [];
  const items = [{ saberId: '', name: t('playerSaber') }, { saberId: 'default', name: t('defaultSaber') }, ...sabers];

  return (
    <SettingsRow
      title={t('shown')}
      description={t('shownDescription')}
      htmlFor="settings-custom-saber"
      control={
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={<Button id="settings-custom-saber" variant="outline" size="sm" className="w-44 justify-between" />}
          >
            <span className="truncate">{items.find(({ saberId }) => saberId === value)?.name ?? t('otherSaber')}</span>
            <ChevronDown className="text-muted-foreground" />
          </PopoverTrigger>
          <PopoverContent size="menu" aria-label={t('shown')}>
            <div className="flex flex-col gap-0.5">
              {items.map((item) => (
                <div key={item.saberId} className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="menu"
                    className="min-w-0 flex-1"
                    aria-pressed={item.saberId === value}
                    disabled={'state' in item && item.state === 'FAILED'}
                    onClick={() => {
                      onChange(item.saberId);
                      setOpen(false);
                    }}
                  >
                    <span className="truncate">{item.name}</span>
                    {'state' in item && item.state !== 'READY' ? (
                      <span className="text-muted-foreground">{t(`states.${item.state}`)}</span>
                    ) : (
                      item.saberId === value && <Check />
                    )}
                  </Button>
                  {'state' in item && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('delete', { name: item.name })}
                      disabled={busy}
                      onClick={() => {
                        remove.mutate(item);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="xs" disabled={busy} onClick={() => fileInputRef.current?.click()}>
            <Upload />
            {t('upload')}
          </Button>
          <SaberBrowserDialog disabled={busy} onSelect={add.mutate} />
          <input
            ref={fileInputRef}
            type="file"
            accept=".saber"
            className="hidden"
            aria-label={t('upload')}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file !== undefined) add.mutate(file);
            }}
          />
        </div>
        {library.data?.signedIn === false && <SignInPrompt />}
        {add.isPending && (
          <p role="status" className="text-muted-foreground text-xs">
            {t('uploading')}
          </p>
        )}
        {error !== null && (
          <p role="alert" className="text-destructive text-xs">
            {error.message}
          </p>
        )}
      </div>
    </SettingsRow>
  );
}

function SignInPrompt() {
  const t = useTranslations('settings.customSabers');
  const site = new URL(env.VITE_SCORESABER_API_URL);
  const elsewhere = site.hostname === 'scoresaber.com' && !location.hostname.endsWith('.scoresaber.com');
  return (
    <p className="text-muted-foreground text-xs leading-normal">
      {t.rich(elsewhere ? 'openWatch' : 'signIn', {
        link: (children) => (
          <a
            className="text-foreground underline underline-offset-2"
            href={
              elsewhere
                ? `https://watch.scoresaber.com${location.pathname}${location.search}`
                : new URL('/login', site).href
            }
            target="_blank"
            rel="noreferrer"
          >
            {children}
          </a>
        ),
      })}
    </p>
  );
}
