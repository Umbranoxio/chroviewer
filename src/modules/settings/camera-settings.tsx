import type { ViewerSettings } from '../../core/viewer-settings';
import { CameraTransformSettings } from './camera-settings/camera-transform-settings';
import { HeadMovementSettings } from './camera-settings/head-movement-settings';
import { OrthoCameraSettings } from './camera-settings/ortho-camera-settings';
import { PreviewCameraSettings } from './camera-settings/preview-camera-settings';
import { ReplayCameraSettings } from './camera-settings/replay-camera-settings';

import { TabsContent } from '@/components/ui/tabs';

export type CameraSettingsUpdate = <Key extends keyof ViewerSettings>(key: Key, value: ViewerSettings[Key]) => void;

interface CameraSettingsProps {
  settings: ViewerSettings;
  hasReplay: boolean;
  onChange: (settings: ViewerSettings) => void;
}

export function CameraSettings({ settings, hasReplay, onChange }: CameraSettingsProps) {
  function update<Key extends keyof ViewerSettings>(key: Key, value: ViewerSettings[Key]) {
    onChange({ ...settings, [key]: value });
  }

  const firstPerson = hasReplay && settings.replayCamera === 'first-person';

  return (
    <TabsContent
      value="camera"
      className="min-h-0 [scrollbar-gutter:stable_both-edges] overflow-y-auto data-[state=inactive]:hidden"
    >
      <div className="flex flex-col gap-6 px-5 py-5">
        {hasReplay && <ReplayCameraSettings settings={settings} update={update} />}
        <PreviewCameraSettings hasReplay={hasReplay} settings={settings} update={update} />
        {firstPerson && (
          <>
            <HeadMovementSettings settings={settings} update={update} />
            <CameraTransformSettings settings={settings} update={update} onChange={onChange} />
          </>
        )}
        {hasReplay && <OrthoCameraSettings settings={settings} update={update} />}
      </div>
    </TabsContent>
  );
}
