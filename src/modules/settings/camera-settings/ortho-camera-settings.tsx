import { useTranslations } from 'use-intl';

import { orthoCameraPatch, orthoCameras, type OrthoCamera, type ViewerSettings } from '../../../core/viewer-settings';
import { SectionReset, SegmentedControl, SettingsRow, SettingsSection } from '../components/settings-layout';
import { OrthoCountControl } from './ortho-count-control';

interface OrthoCameraSettingsProps {
  settings: ViewerSettings;
  onChange: (settings: ViewerSettings) => void;
}

const positionKeys: (keyof ViewerSettings)[] = [
  'orthoCameraX',
  'orthoCameraY',
  'secondOrthoCameraX',
  'secondOrthoCameraY',
];

export function OrthoCameraSettings({ settings, onChange }: OrthoCameraSettingsProps) {
  const t = useTranslations('settings.camera');
  const views: { value: OrthoCamera['view']; label: string }[] = [
    { value: 'left', label: t('leftView') },
    { value: 'back', label: t('backView') },
    { value: 'right', label: t('rightView') },
  ];

  function update(patch: Partial<ViewerSettings>) {
    onChange({ ...settings, ...patch });
  }

  return (
    <SettingsSection
      title={t('orthoCameras')}
      action={
        settings.orthoCameraEnabled && (
          <SectionReset title={t('orthoPositions')} keys={positionKeys} settings={settings} onChange={onChange} />
        )
      }
    >
      <SettingsRow
        title={t('orthoCameras')}
        description={t('orthoCamerasDescription')}
        control={<OrthoCountControl settings={settings} onChange={update} />}
      />
      {orthoCameras(settings).map((camera, index) => {
        const title = t(index === 0 ? 'firstOrthoView' : 'secondOrthoView');
        return (
          <SettingsRow
            key={index}
            title={title}
            control={
              <SegmentedControl
                label={title}
                value={camera.view}
                options={views}
                onValueChange={(view) => {
                  update(orthoCameraPatch(index, { ...camera, view }));
                }}
              />
            }
          />
        );
      })}
    </SettingsSection>
  );
}
