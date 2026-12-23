type MirrorQuality = 'none' | 'low' | 'medium' | 'high';
export type NoteReflectionQuality = 'low' | 'medium' | 'high';

export interface QualitySettings {
  mirrorQuality: MirrorQuality;
  noteReflectionQuality: NoteReflectionQuality;
}

export const DEFAULT_QUALITY: QualitySettings = {
  mirrorQuality: 'high',
  noteReflectionQuality: 'medium',
};

export const mirrorTextureSize = (quality: MirrorQuality) =>
  quality === 'low' ? 512 : quality === 'medium' ? 1024 : 2048;
