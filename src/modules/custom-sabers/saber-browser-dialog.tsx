import { useDeferredValue, useMemo, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useFormatter, useTranslations } from 'use-intl';

import {
  filterModelSaber,
  modelSaberCatalogueQueryOptions,
  type ModelSaberAsset,
} from '../../sources/beatmods/provider';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { InputGroup, InputGroupInput } from '@/components/ui/input-group';

const pageSize = 24;

interface SaberBrowserDialogProps {
  disabled: boolean;
  onSelect: (asset: ModelSaberAsset) => void;
}

export function SaberBrowserDialog({ disabled, onSelect }: SaberBrowserDialogProps) {
  const t = useTranslations('settings.customSabers');
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const search = useDeferredValue(query);
  const catalogue = useQuery({ ...modelSaberCatalogueQueryOptions, enabled: open });
  const matches = useMemo(() => filterModelSaber(catalogue.data ?? [], search), [catalogue.data, search]);
  const pages = Math.ceil(matches.length / pageSize);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="secondary" size="xs" disabled={disabled} />}>
        <Search />
        {t('browse')}
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <div className="flex flex-col gap-4 border-b px-5 pt-5 pb-4">
          <div>
            <DialogTitle render={<h2 className="text-base font-semibold" />}>{t('browserTitle')}</DialogTitle>
            <DialogDescription render={<p className="text-muted-foreground mt-1 text-sm" />}>
              {t('browserHint')}
            </DialogDescription>
          </div>
          <InputGroup>
            <Search className="text-muted-foreground ml-3 size-4 shrink-0" aria-hidden="true" />
            <InputGroupInput
              type="text"
              value={query}
              aria-label={t('search')}
              placeholder={t('search')}
              onChange={(event) => {
                setQuery(event.currentTarget.value);
                setPage(1);
              }}
            />
          </InputGroup>
        </div>
        <div className="min-h-64 flex-1 overflow-y-auto p-5">
          {catalogue.isPending && <p className="text-muted-foreground py-16 text-center text-sm">{t('loading')}</p>}
          {catalogue.isError && (
            <p role="alert" className="text-destructive py-16 text-center text-sm">
              {catalogue.error.message}
            </p>
          )}
          {catalogue.isSuccess && matches.length === 0 && (
            <p className="text-muted-foreground py-16 text-center text-sm">{t('noResults')}</p>
          )}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {matches.slice((page - 1) * pageSize, page * pageSize).map((asset) => (
              <li key={asset.id}>
                <button
                  type="button"
                  className="border-border hover:border-foreground/40 focus-visible:ring-ring/40 flex w-full cursor-pointer flex-col overflow-hidden rounded-lg border text-left transition-colors outline-none focus-visible:ring-3"
                  onClick={() => {
                    setOpen(false);
                    onSelect(asset);
                  }}
                >
                  <img
                    src={asset.icon ?? undefined}
                    alt=""
                    loading="lazy"
                    className="bg-secondary aspect-square w-full object-cover"
                  />
                  <span className="flex min-w-0 flex-col gap-0.5 p-2.5">
                    <span className="truncate text-sm font-medium">{asset.name}</span>
                    <span className="text-muted-foreground truncate text-xs">{asset.creator}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between border-t px-5 py-3">
            <Button
              variant="ghost"
              size="sm"
              disabled={page === 1}
              onClick={() => {
                setPage(page - 1);
              }}
            >
              <ChevronLeft />
              {t('previous')}
            </Button>
            <span className="text-muted-foreground text-xs tabular-nums">
              {t('page', {
                page: format.number(page, 'integer'),
                pages: format.number(pages, 'integer'),
              })}
            </span>
            <Button
              variant="ghost"
              size="sm"
              disabled={page >= pages}
              onClick={() => {
                setPage(page + 1);
              }}
            >
              {t('next')}
              <ChevronRight />
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
