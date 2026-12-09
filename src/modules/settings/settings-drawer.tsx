import { useState } from 'react';

import { useTranslations } from 'use-intl';

import type { ViewerSettings } from '../../core/viewer-settings';
import { CameraSettings } from './camera-settings';
import { CosmeticsSettings } from './cosmetics-settings';
import { GeneralSettings } from './general-settings';
import { GraphicsSettings } from './graphics-settings';

import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

import logoUrl from '@/app/assets/logo.svg?url';

interface SettingsDrawerProps {
  open: boolean;
  settings: ViewerSettings;
  environments: readonly { id: string; title: string }[];
  hasReplay: boolean;
  isMapPreview: boolean;
  onChange: (settings: ViewerSettings) => void;
  onClose: () => void;
}

export function SettingsDrawer({
  open,
  settings,
  environments,
  hasReplay,
  isMapPreview,
  onChange,
  onClose,
}: SettingsDrawerProps) {
  const t = useTranslations('settings');
  const tc = useTranslations('common');
  const [tab, setTab] = useState('general');

  return (
    <Sheet
      modal={false}
      disablePointerDismissal
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <SheetContent showOverlay={false} className="w-[92vw] max-w-none overflow-hidden sm:max-w-lg">
        <SheetHeader variant="brand" className="shrink-0">
          <div className="flex items-center gap-4">
            <SheetTitle variant="brand" className="flex shrink-0 items-center">
              <img className="size-7" src={logoUrl} alt="" aria-hidden="true" />
              {t('title')}
            </SheetTitle>
            <div className="from-border h-px flex-1 bg-gradient-to-r to-transparent" aria-hidden="true" />
          </div>
        </SheetHeader>
        <Tabs value={tab} gap="none" className="min-h-0 flex-1" onValueChange={setTab}>
          <div className="shrink-0 px-5 pt-4">
            <TabsList>
              <TabsTrigger value="general">{tc('general')}</TabsTrigger>
              <TabsTrigger value="graphics">{tc('graphics')}</TabsTrigger>
              <TabsTrigger value="camera">{tc('camera')}</TabsTrigger>
              <TabsTrigger value="cosmetics">{tc('cosmetics')}</TabsTrigger>
            </TabsList>
          </div>
          <GeneralSettings
            active={open && tab === 'general'}
            settings={settings}
            isMapPreview={isMapPreview}
            onChange={onChange}
          />
          <GraphicsSettings settings={settings} onChange={onChange} />
          <CameraSettings settings={settings} hasReplay={hasReplay} onChange={onChange} />
          <CosmeticsSettings settings={settings} environments={environments} onChange={onChange} />
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
