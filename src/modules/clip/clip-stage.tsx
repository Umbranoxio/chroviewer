import type { ReactNode } from 'react';

import { X } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { aspectRatios } from './clip-options';
import { ClipTextOverlay } from './meme';
import type { Clip } from './use-clip';

import { Button } from '@/components/ui/button';

import { cn, type CssVars } from '@/lib/utils';

export function ClipHeader({ title, onClose }: { title: string; onClose: () => void }) {
  const t = useTranslations('viewer.clip');
  return (
    <header className="flex h-16 shrink-0 items-center gap-2 px-3 pt-1 pr-48 @max-2xl/stage:h-12">
      <Button variant="stage" size="icon-sm" aria-label={t('close')} title={t('close')} onClick={onClose}>
        <X />
      </Button>
      <h1 className="shrink-0 text-sm font-semibold">{t('title')}</h1>
      <span className="text-muted-foreground truncate text-sm">{title}</span>
    </header>
  );
}

export function ClipStage({ children, clip }: { children: ReactNode; clip: Clip }) {
  const { active, options, phase } = clip;
  const style: CssVars<'--clip-aspect'> = { '--clip-aspect': String(aspectRatios[options.aspect]) };
  return (
    <div
      className={cn(
        active ? '@container-size relative mx-5 grid min-h-0 flex-1 place-items-center' : 'absolute inset-0',
      )}
    >
      <div
        className={cn(
          active
            ? 'relative aspect-(--clip-aspect) w-[min(100cqw,calc(100cqh*var(--clip-aspect)))] overflow-hidden rounded-lg ring-1 ring-foreground/15'
            : 'absolute inset-0',
        )}
        style={style}
      >
        {children}
        {active && phase.kind !== 'done' && options.format === 'meme' && <ClipTextOverlay texts={options.texts} />}
        {active && phase.kind === 'done' && <ClipPreview file={phase.file} url={phase.url} />}
      </div>
    </div>
  );
}

function ClipPreview({ file, url }: { file: File; url: string }) {
  const className = 'absolute inset-0 z-30 size-full bg-black object-contain';
  return file.type === 'image/gif' ? (
    <img className={className} src={url} alt={file.name} />
  ) : (
    <video className={className} src={url} aria-label={file.name} autoPlay controls loop playsInline />
  );
}
