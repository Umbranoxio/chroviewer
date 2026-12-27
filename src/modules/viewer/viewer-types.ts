import type { InfoColorScheme, InfoDifficulty } from '../../core/beatmap/info';
import type { Difficulty } from '../../core/beatmap/types';
import type { MapRenderData } from '../../core/placement/map-render-data';
import type { MapLocks } from '../../core/viewer-settings';
import type { ConfigurableViewerSource } from '../../sources/source-types';

export interface MapMeta {
  title: string;
  subtitle: string;
  author: string;
  mapper: string;
}

export interface DifficultyRow {
  key: string;
  label: string;
  difficulty?: Difficulty | { load: () => Promise<Difficulty> };
  infoDifficulty?: InfoDifficulty;
  environmentId?: string;
  replayEnvironmentId?: string;
  colorScheme?: InfoColorScheme;
  replayMatch?: boolean;
  legacyNoodleV2Semantics?: boolean;
}

export interface MapIdentity {
  key: string;
  hash: string;
}

export interface ViewerSourceLink {
  type: 'map' | 'replay';
  url: string;
}

export interface ActiveSelection {
  data: MapRenderData;
  jumpDistance: number;
  environmentId: string;
  mapEnvironmentId: string;
  replayEnvironmentId?: string;
  locks: MapLocks;
  mapColorScheme?: InfoColorScheme;
}

export type TransportPanel = 'beat' | 'camera' | 'lights' | 'options' | 'speed' | 'volume';

export type ViewerPanel = 'about' | 'share' | TransportPanel | null;

export type DockPanel = 'chat' | 'settings';

export type ViewerSource = ConfigurableViewerSource | 'link';
