import { Result } from 'better-result';
import * as z from 'zod/mini';

import type { InfoColorScheme } from './beatmap/info';
import type { ChromaEnvironmentData } from './chroma-environment';
import type { Rgb } from './colors';
import { MAX_HSV_PROFILE_BYTES } from './replay/hit-score-visualizer-profile';
import { replayColorScheme } from './replay/play-settings';
import type { PPRealm } from './replay/pp';
import type { ReplayMetadata } from './replay/types';

export interface ViewerSettings {
  graphicsQuality: 'none' | 'low' | 'medium' | 'high';
  noteReflectionQuality: 'low' | 'medium' | 'high';
  screenDisplacementEffects: boolean;
  slashParticles: number;
  explosionParticles: number;
  dustParticles: boolean;
  fog: boolean;
  cameraNoise: boolean;
  previewHitNotes: boolean;
  previewHitLine: boolean;
  showHitboxes: boolean;
  noteScale: number;
  jumpDistance: number;
  wallVisibility: WallVisibility;
  previewNotesLookAtPlayer: boolean;
  renderScale: number;
  fpsCap: number;
  showFps: boolean;
  staticLights: boolean;
  preferReplayColors: boolean;
  preferReplayEnvironment: boolean;
  overrideEnvironment: boolean;
  environmentOverrideId: string;
  customColors: boolean;
  leftColor: string;
  rightColor: string;
  obstacleColor: string;
  environmentLeftColor: string;
  environmentRightColor: string;
  environmentWhiteColor: string;
  environmentLeftBoostColor: string;
  environmentRightBoostColor: string;
  environmentWhiteBoostColor: string;
  overrideHsvProfile: boolean;
  preferReplayHsvProfile: boolean;
  hsvProfile: string;
  customSaberId: string;
  showSabers: boolean;
  saberScale: number;
  saberBladeLength: number;
  saberBladeWidth: number;
  saberTipWidth: number;
  saberHiltLength: number;
  saberHiltWidth: number;
  saberRingCount: number;
  showSaberTrails: boolean;
  saberTrailDuration: number;
  saberTrailWidth: number;
  saberTrailBrightness: number;
  saberXOffset: number;
  saberYOffset: number;
  saberZOffset: number;
  saberXRotation: number;
  saberYRotation: number;
  saberZRotation: number;
  hitsounds: boolean;
  hitsoundPreset: HitsoundPreset;
  customGoodHitsound: string | null;
  customBadHitsound: string | null;
  masterMuted: boolean;
  songMuted: boolean;
  masterVolume: number;
  songVolume: number;
  hitsoundVolume: number;
  audioOffsetMs: number;
  showBookmarks: boolean;
  reverseTimelineScroll: boolean;
  ppCounter: 'off' | PPRealm;
  showHeadset: boolean;
  showHud: boolean;
  orthoCameraEnabled: boolean;
  orthoCameraView: 'back' | 'left' | 'right';
  orthoCameraX: number;
  orthoCameraY: number;
  secondOrthoCameraEnabled: boolean;
  secondOrthoCameraView: 'back' | 'left' | 'right';
  secondOrthoCameraX: number;
  secondOrthoCameraY: number;
  replayCamera: 'static' | 'follow' | 'first-person';
  replayCameraSmoothing: boolean;
  replayCameraSmoothingSpeed: number;
  replayCameraFov: number;
  previewCameraDistance: number;
  fixedCameraDistance: number;
  replayCameraXOffset: number;
  replayCameraYOffset: number;
  replayCameraDepthOffset: number;
  replayCameraXRotation: number;
  replayCameraYRotation: number;
  replayCameraZRotation: number;
  replayCameraForceUpright: boolean;
  autoHide: boolean;
  liveChatCollapsed: boolean;
  keepMapInfoVisible: boolean;
}

export type WallVisibility = 'all' | 'lanes' | 'none';

export interface OrthoCamera {
  view: ViewerSettings['orthoCameraView'];
  x: number;
  y: number;
}

export type HitsoundPreset = z.infer<typeof hitsoundPresetSchema>;

export const MAX_CUT_PARTICLES = 3;
export const MIN_AUDIO_OFFSET_MS = -1000;
export const MAX_AUDIO_OFFSET_MS = 1000;

export type ReplayCameraSettings = Pick<
  ViewerSettings,
  | 'showHeadset'
  | 'showHud'
  | 'orthoCameraEnabled'
  | 'orthoCameraView'
  | 'orthoCameraX'
  | 'orthoCameraY'
  | 'secondOrthoCameraEnabled'
  | 'secondOrthoCameraView'
  | 'secondOrthoCameraX'
  | 'secondOrthoCameraY'
  | 'replayCamera'
  | 'replayCameraSmoothing'
  | 'replayCameraSmoothingSpeed'
  | 'replayCameraFov'
  | 'previewCameraDistance'
  | 'fixedCameraDistance'
  | 'replayCameraXOffset'
  | 'replayCameraYOffset'
  | 'replayCameraDepthOffset'
  | 'replayCameraXRotation'
  | 'replayCameraYRotation'
  | 'replayCameraZRotation'
  | 'replayCameraForceUpright'
>;

export type CutParticleSettings = Pick<ViewerSettings, 'slashParticles' | 'explosionParticles'>;

export type ReplayTrailSettings = Pick<
  ViewerSettings,
  'showSaberTrails' | 'saberTrailDuration' | 'saberTrailWidth' | 'saberTrailBrightness'
>;

export type ReplaySaberSettings = Pick<
  ViewerSettings,
  | 'showSabers'
  | 'saberScale'
  | 'saberBladeLength'
  | 'saberBladeWidth'
  | 'saberTipWidth'
  | 'saberHiltLength'
  | 'saberHiltWidth'
  | 'saberRingCount'
  | 'saberXOffset'
  | 'saberYOffset'
  | 'saberZOffset'
  | 'saberXRotation'
  | 'saberYRotation'
  | 'saberZRotation'
> &
  ReplayTrailSettings;

export const DEFAULT_REPLAY_CAMERA_SETTINGS: ReplayCameraSettings = {
  showHeadset: true,
  showHud: true,
  orthoCameraEnabled: false,
  orthoCameraView: 'back',
  orthoCameraX: 0.99,
  orthoCameraY: 0.12,
  secondOrthoCameraEnabled: false,
  secondOrthoCameraView: 'left',
  secondOrthoCameraX: 0.99,
  secondOrthoCameraY: 0.62,
  replayCamera: 'first-person',
  replayCameraSmoothing: true,
  replayCameraSmoothingSpeed: 4,
  replayCameraFov: 70,
  previewCameraDistance: 2,
  fixedCameraDistance: 4,
  replayCameraXOffset: 0,
  replayCameraYOffset: 0,
  replayCameraDepthOffset: -0.55,
  replayCameraXRotation: 0,
  replayCameraYRotation: 0,
  replayCameraZRotation: 0,
  replayCameraForceUpright: false,
};

export const DEFAULT_REPLAY_TRAIL_SETTINGS: ReplayTrailSettings = {
  showSaberTrails: true,
  saberTrailDuration: 0.29,
  saberTrailWidth: 0.25,
  saberTrailBrightness: 1,
};

export const DEFAULT_REPLAY_SABER_SETTINGS: ReplaySaberSettings = {
  showSabers: true,
  saberScale: 1,
  saberBladeLength: 1,
  saberBladeWidth: 1,
  saberTipWidth: 0.2,
  saberHiltLength: 0.16,
  saberHiltWidth: 1,
  saberRingCount: 5,
  ...DEFAULT_REPLAY_TRAIL_SETTINGS,
  saberXOffset: 0,
  saberYOffset: 0,
  saberZOffset: 0,
  saberXRotation: 0,
  saberYRotation: 0,
  saberZRotation: 0,
};

export const DEFAULT_VIEWER_SETTINGS: ViewerSettings = {
  graphicsQuality: 'high',
  noteReflectionQuality: 'medium',
  screenDisplacementEffects: true,
  slashParticles: 0.8,
  explosionParticles: 0.1,
  dustParticles: true,
  fog: true,
  cameraNoise: true,
  previewHitNotes: true,
  previewHitLine: false,
  showHitboxes: false,
  noteScale: 1,
  jumpDistance: 0,
  wallVisibility: 'all',
  previewNotesLookAtPlayer: false,
  renderScale: 1,
  fpsCap: 0,
  showFps: false,
  staticLights: false,
  preferReplayColors: true,
  preferReplayEnvironment: true,
  overrideEnvironment: false,
  environmentOverrideId: 'BigMirrorEnvironment',
  customColors: false,
  leftColor: '#c81414',
  rightColor: '#288ed2',
  obstacleColor: '#ff3030',
  environmentLeftColor: '#d91616',
  environmentRightColor: '#30acff',
  environmentWhiteColor: '#b9b9b9',
  environmentLeftBoostColor: '#d91616',
  environmentRightBoostColor: '#30acff',
  environmentWhiteBoostColor: '#b9b9b9',
  overrideHsvProfile: false,
  preferReplayHsvProfile: true,
  hsvProfile: '',
  customSaberId: '',
  ...DEFAULT_REPLAY_SABER_SETTINGS,
  hitsounds: true,
  hitsoundPreset: 'default',
  customGoodHitsound: null,
  customBadHitsound: null,
  masterMuted: false,
  songMuted: false,
  masterVolume: 1,
  songVolume: 1,
  hitsoundVolume: 1,
  audioOffsetMs: 0,
  showBookmarks: false,
  reverseTimelineScroll: false,
  ppCounter: 'ppv3',
  ...DEFAULT_REPLAY_CAMERA_SETTINGS,
  autoHide: true,
  liveChatCollapsed: false,
  keepMapInfoVisible: false,
};

const storageKey = 'chroviewer.settings.v11';
const hexPattern = /^#[0-9a-f]{6}$/i;
const mobileUserAgent = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;

interface MobileDeviceInfo {
  userAgent: string;
  maxTouchPoints: number;
}

function numberSetting(fallback: number, minimum: number, maximum: number) {
  return z.pipe(
    z.catch(z.number(), fallback),
    z.transform((value) => Math.min(Math.max(value, minimum), maximum)),
  );
}

function integerSetting(fallback: number, minimum: number, maximum: number) {
  return z.pipe(
    numberSetting(fallback, minimum, maximum),
    z.transform((value) => Math.round(value)),
  );
}

function hexColorSchema(fallback: string) {
  return z.catch(
    z.pipe(
      z.string().check(z.regex(hexPattern)),
      z.transform((value) => value.toLowerCase()),
    ),
    fallback,
  );
}

const hitsoundPresetSchema = z.enum([
  'default',
  'ChromapperTick',
  'OsuHitsound',
  'ThumpyHitsound',
  'GalxHitsound',
  'RabbitViewerTick',
  'custom',
]);

const viewerSettingsObjectSchema = z.object({
  graphicsQuality: z.catch(z.enum(['none', 'low', 'medium', 'high']), DEFAULT_VIEWER_SETTINGS.graphicsQuality),
  noteReflectionQuality: z.catch(z.enum(['low', 'medium', 'high']), DEFAULT_VIEWER_SETTINGS.noteReflectionQuality),
  screenDisplacementEffects: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.screenDisplacementEffects),
  slashParticles: numberSetting(DEFAULT_VIEWER_SETTINGS.slashParticles, 0, MAX_CUT_PARTICLES),
  explosionParticles: numberSetting(DEFAULT_VIEWER_SETTINGS.explosionParticles, 0, MAX_CUT_PARTICLES),
  dustParticles: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.dustParticles),
  fog: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.fog),
  cameraNoise: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.cameraNoise),
  previewHitNotes: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.previewHitNotes),
  previewHitLine: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.previewHitLine),
  showHitboxes: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.showHitboxes),
  noteScale: numberSetting(DEFAULT_VIEWER_SETTINGS.noteScale, 0.25, 2),
  jumpDistance: numberSetting(DEFAULT_VIEWER_SETTINGS.jumpDistance, 0, 100),
  wallVisibility: z.catch(z.enum(['all', 'lanes', 'none']), DEFAULT_VIEWER_SETTINGS.wallVisibility),
  previewNotesLookAtPlayer: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.previewNotesLookAtPlayer),
  renderScale: numberSetting(DEFAULT_VIEWER_SETTINGS.renderScale, 0.5, 1.5),
  fpsCap: integerSetting(DEFAULT_VIEWER_SETTINGS.fpsCap, 0, 1000),
  showFps: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.showFps),
  staticLights: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.staticLights),
  preferReplayColors: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.preferReplayColors),
  preferReplayEnvironment: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.preferReplayEnvironment),
  overrideEnvironment: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.overrideEnvironment),
  environmentOverrideId: z.catch(z.string(), DEFAULT_VIEWER_SETTINGS.environmentOverrideId),
  customColors: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.customColors),
  leftColor: hexColorSchema(DEFAULT_VIEWER_SETTINGS.leftColor),
  rightColor: hexColorSchema(DEFAULT_VIEWER_SETTINGS.rightColor),
  obstacleColor: hexColorSchema(DEFAULT_VIEWER_SETTINGS.obstacleColor),
  environmentLeftColor: hexColorSchema(DEFAULT_VIEWER_SETTINGS.environmentLeftColor),
  environmentRightColor: hexColorSchema(DEFAULT_VIEWER_SETTINGS.environmentRightColor),
  environmentWhiteColor: hexColorSchema(DEFAULT_VIEWER_SETTINGS.environmentWhiteColor),
  environmentLeftBoostColor: hexColorSchema(DEFAULT_VIEWER_SETTINGS.environmentLeftBoostColor),
  environmentRightBoostColor: hexColorSchema(DEFAULT_VIEWER_SETTINGS.environmentRightBoostColor),
  environmentWhiteBoostColor: hexColorSchema(DEFAULT_VIEWER_SETTINGS.environmentWhiteBoostColor),
  overrideHsvProfile: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.overrideHsvProfile),
  preferReplayHsvProfile: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.preferReplayHsvProfile),
  hsvProfile: z.catch(z.string().check(z.maxLength(MAX_HSV_PROFILE_BYTES)), DEFAULT_VIEWER_SETTINGS.hsvProfile),
  customSaberId: z.catch(z.union([z.enum(['', 'default']), z.uuid()]), ''),
  showSabers: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.showSabers),
  saberScale: numberSetting(DEFAULT_VIEWER_SETTINGS.saberScale, 0.25, 3),
  saberBladeLength: numberSetting(DEFAULT_VIEWER_SETTINGS.saberBladeLength, 0.1, 2),
  saberBladeWidth: numberSetting(DEFAULT_VIEWER_SETTINGS.saberBladeWidth, 0.25, 4),
  saberTipWidth: numberSetting(DEFAULT_VIEWER_SETTINGS.saberTipWidth, 0, 1),
  saberHiltLength: numberSetting(DEFAULT_VIEWER_SETTINGS.saberHiltLength, 0.04, 0.4),
  saberHiltWidth: numberSetting(DEFAULT_VIEWER_SETTINGS.saberHiltWidth, 0.25, 3),
  saberRingCount: integerSetting(DEFAULT_VIEWER_SETTINGS.saberRingCount, 0, 5),
  showSaberTrails: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.showSaberTrails),
  saberTrailDuration: numberSetting(DEFAULT_VIEWER_SETTINGS.saberTrailDuration, 0.05, 1),
  saberTrailWidth: numberSetting(DEFAULT_VIEWER_SETTINGS.saberTrailWidth, 0.05, 1),
  saberTrailBrightness: numberSetting(DEFAULT_VIEWER_SETTINGS.saberTrailBrightness, 0, 2),
  saberXOffset: numberSetting(DEFAULT_VIEWER_SETTINGS.saberXOffset, -0.25, 0.25),
  saberYOffset: numberSetting(DEFAULT_VIEWER_SETTINGS.saberYOffset, -0.25, 0.25),
  saberZOffset: numberSetting(DEFAULT_VIEWER_SETTINGS.saberZOffset, -0.25, 0.25),
  saberXRotation: numberSetting(DEFAULT_VIEWER_SETTINGS.saberXRotation, -45, 45),
  saberYRotation: numberSetting(DEFAULT_VIEWER_SETTINGS.saberYRotation, -45, 45),
  saberZRotation: numberSetting(DEFAULT_VIEWER_SETTINGS.saberZRotation, -45, 45),
  hitsounds: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.hitsounds),
  hitsoundPreset: z.catch(hitsoundPresetSchema, DEFAULT_VIEWER_SETTINGS.hitsoundPreset),
  customGoodHitsound: z.catch(z.nullable(z.string()), DEFAULT_VIEWER_SETTINGS.customGoodHitsound),
  customBadHitsound: z.catch(z.nullable(z.string()), DEFAULT_VIEWER_SETTINGS.customBadHitsound),
  masterMuted: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.masterMuted),
  songMuted: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.songMuted),
  masterVolume: numberSetting(DEFAULT_VIEWER_SETTINGS.masterVolume, 0, 1),
  songVolume: numberSetting(DEFAULT_VIEWER_SETTINGS.songVolume, 0, 1),
  hitsoundVolume: numberSetting(DEFAULT_VIEWER_SETTINGS.hitsoundVolume, 0, 1),
  audioOffsetMs: integerSetting(DEFAULT_VIEWER_SETTINGS.audioOffsetMs, MIN_AUDIO_OFFSET_MS, MAX_AUDIO_OFFSET_MS),
  showBookmarks: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.showBookmarks),
  reverseTimelineScroll: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.reverseTimelineScroll),
  ppCounter: z.catch(z.enum(['off', 'ppv3', 'main']), DEFAULT_VIEWER_SETTINGS.ppCounter),
  showHeadset: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.showHeadset),
  showHud: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.showHud),
  orthoCameraEnabled: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.orthoCameraEnabled),
  orthoCameraView: z.catch(z.enum(['back', 'left', 'right']), DEFAULT_VIEWER_SETTINGS.orthoCameraView),
  orthoCameraX: numberSetting(DEFAULT_VIEWER_SETTINGS.orthoCameraX, 0, 1),
  orthoCameraY: numberSetting(DEFAULT_VIEWER_SETTINGS.orthoCameraY, 0, 1),
  secondOrthoCameraEnabled: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.secondOrthoCameraEnabled),
  secondOrthoCameraView: z.catch(z.enum(['back', 'left', 'right']), DEFAULT_VIEWER_SETTINGS.secondOrthoCameraView),
  secondOrthoCameraX: numberSetting(DEFAULT_VIEWER_SETTINGS.secondOrthoCameraX, 0, 1),
  secondOrthoCameraY: numberSetting(DEFAULT_VIEWER_SETTINGS.secondOrthoCameraY, 0, 1),
  replayCamera: z.catch(z.enum(['static', 'follow', 'first-person']), DEFAULT_VIEWER_SETTINGS.replayCamera),
  replayCameraSmoothing: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.replayCameraSmoothing),
  replayCameraSmoothingSpeed: numberSetting(DEFAULT_VIEWER_SETTINGS.replayCameraSmoothingSpeed, 1, 20),
  replayCameraFov: numberSetting(DEFAULT_VIEWER_SETTINGS.replayCameraFov, 60, 120),
  previewCameraDistance: numberSetting(DEFAULT_VIEWER_SETTINGS.previewCameraDistance, 0, 10),
  fixedCameraDistance: numberSetting(DEFAULT_VIEWER_SETTINGS.fixedCameraDistance, 2, 10),
  replayCameraXOffset: numberSetting(DEFAULT_VIEWER_SETTINGS.replayCameraXOffset, -10, 10),
  replayCameraYOffset: numberSetting(DEFAULT_VIEWER_SETTINGS.replayCameraYOffset, -10, 10),
  replayCameraDepthOffset: numberSetting(DEFAULT_VIEWER_SETTINGS.replayCameraDepthOffset, -10, 10),
  replayCameraXRotation: numberSetting(DEFAULT_VIEWER_SETTINGS.replayCameraXRotation, -180, 180),
  replayCameraYRotation: numberSetting(DEFAULT_VIEWER_SETTINGS.replayCameraYRotation, -180, 180),
  replayCameraZRotation: numberSetting(DEFAULT_VIEWER_SETTINGS.replayCameraZRotation, -180, 180),
  replayCameraForceUpright: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.replayCameraForceUpright),
  autoHide: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.autoHide),
  liveChatCollapsed: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.liveChatCollapsed),
  keepMapInfoVisible: z.catch(z.boolean(), DEFAULT_VIEWER_SETTINGS.keepMapInfoVisible),
});

const viewerSettingsSchema = z.catch(viewerSettingsObjectSchema, DEFAULT_VIEWER_SETTINGS);
export const viewerSettingsPatchSchema = z.partial(viewerSettingsObjectSchema);

type ViewerSettingsInput = Parameters<typeof viewerSettingsSchema.parse>[0];

export function sanitizeViewerSettings(value: ViewerSettingsInput): ViewerSettings {
  return z.parse(viewerSettingsSchema, value);
}

const browserMobileDevice = z.safeParse(
  z.object({ userAgent: z.string(), maxTouchPoints: z.number() }),
  globalThis.navigator,
);

export function isMobileDevice(
  device: MobileDeviceInfo | undefined = browserMobileDevice.success ? browserMobileDevice.data : undefined,
) {
  if (device === undefined) return false;
  return (
    mobileUserAgent.test(device.userAgent) || (device.maxTouchPoints > 1 && device.userAgent.includes('Macintosh'))
  );
}

export function loadViewerSettings(
  storage: Pick<Storage, 'getItem'> = localStorage,
  mobile = isMobileDevice(),
): ViewerSettings {
  const defaults: ViewerSettings = mobile
    ? { ...DEFAULT_VIEWER_SETTINGS, graphicsQuality: 'medium' }
    : DEFAULT_VIEWER_SETTINGS;
  const migrations: readonly (readonly [string, (settings: ViewerSettings) => ViewerSettings])[] = [
    [storageKey, (settings) => settings],
    ['chroviewer.settings.v10', migratePreviewCameraDistance],
    ['chroviewer.settings.v9', migrateFromV9],
    ['chroviewer.settings.v8', migrateFromV9],
    ['chroviewer.settings.v7', migrateFromV9],
    ['chroviewer.settings.v6', migrateFromV9],
    ['chroviewer.settings.v5', (settings) => migrateFromV9(migrateIncorrectDefaultColors(settings))],
    ['chroviewer.settings.v4', (settings) => migrateFromV9(migrateLegacyColorOverrides(settings))],
    ['chroviewer.settings.v3', (settings) => migrateFromV9(migrateLegacyColorOverrides(settings))],
    [
      'chroviewer.settings.v2',
      (settings) => {
        const migrated = migrateFromV9(migrateLegacyColorOverrides(settings));
        return migrated.graphicsQuality === 'medium'
          ? { ...migrated, graphicsQuality: defaults.graphicsQuality }
          : migrated;
      },
    ],
    [
      'chroviewer.settings.v1',
      (settings) => {
        const migrated = migrateFromV9(migrateLegacyColorOverrides(settings));
        return migrated.graphicsQuality === 'high'
          ? { ...migrated, graphicsQuality: defaults.graphicsQuality }
          : migrated;
      },
    ],
  ];

  for (const [key, migrate] of migrations) {
    const text = storage.getItem(key);
    if (text === null) continue;
    const parsed = Result.try(() => sanitizeViewerSettings(JSON.parse(text)));
    return parsed.isOk() ? migrate(parsed.value) : defaults;
  }
  return defaults;
}

function migrateFromV9(settings: ViewerSettings): ViewerSettings {
  return migratePreviewCameraDistance({ ...settings, ...DEFAULT_REPLAY_SABER_SETTINGS });
}

function migratePreviewCameraDistance(settings: ViewerSettings): ViewerSettings {
  return settings.previewCameraDistance === 4
    ? { ...settings, previewCameraDistance: DEFAULT_VIEWER_SETTINGS.previewCameraDistance }
    : settings;
}

function migrateIncorrectDefaultColors(settings: ViewerSettings): ViewerSettings {
  if (
    settings.leftColor !== '#bb0000' ||
    settings.rightColor !== '#005ebc' ||
    settings.obstacleColor !== '#ff0000' ||
    settings.environmentLeftColor !== '#ff0000' ||
    settings.environmentRightColor !== '#0048ff' ||
    settings.environmentWhiteColor !== '#b9b9b9' ||
    settings.environmentLeftBoostColor !== '#ff0000' ||
    settings.environmentRightBoostColor !== '#0048ff' ||
    settings.environmentWhiteBoostColor !== '#b9b9b9'
  )
    return settings;
  return {
    ...settings,
    leftColor: DEFAULT_VIEWER_SETTINGS.leftColor,
    rightColor: DEFAULT_VIEWER_SETTINGS.rightColor,
    obstacleColor: DEFAULT_VIEWER_SETTINGS.obstacleColor,
    environmentLeftColor: DEFAULT_VIEWER_SETTINGS.environmentLeftColor,
    environmentRightColor: DEFAULT_VIEWER_SETTINGS.environmentRightColor,
    environmentWhiteColor: DEFAULT_VIEWER_SETTINGS.environmentWhiteColor,
    environmentLeftBoostColor: DEFAULT_VIEWER_SETTINGS.environmentLeftBoostColor,
    environmentRightBoostColor: DEFAULT_VIEWER_SETTINGS.environmentRightBoostColor,
    environmentWhiteBoostColor: DEFAULT_VIEWER_SETTINGS.environmentWhiteBoostColor,
  };
}

function migrateLegacyColorOverrides(settings: ViewerSettings): ViewerSettings {
  return {
    ...settings,
    obstacleColor: settings.leftColor,
    environmentLeftColor: settings.leftColor,
    environmentRightColor: settings.rightColor,
    environmentLeftBoostColor: settings.leftColor,
    environmentRightBoostColor: settings.rightColor,
  };
}

export function saveViewerSettings(settings: ViewerSettings, storage: Pick<Storage, 'setItem'> = localStorage) {
  storage.setItem(storageKey, JSON.stringify(settings));
}

export function orthoCameras(settings: ReplayCameraSettings): OrthoCamera[] {
  if (!settings.orthoCameraEnabled) return [];
  const first = { view: settings.orthoCameraView, x: settings.orthoCameraX, y: settings.orthoCameraY };
  if (!settings.secondOrthoCameraEnabled) return [first];
  return [
    first,
    { view: settings.secondOrthoCameraView, x: settings.secondOrthoCameraX, y: settings.secondOrthoCameraY },
  ];
}

export function orthoCameraPatch(index: number, { view, x, y }: OrthoCamera): Partial<ReplayCameraSettings> {
  return index === 0
    ? { orthoCameraView: view, orthoCameraX: x, orthoCameraY: y }
    : { secondOrthoCameraView: view, secondOrthoCameraX: x, secondOrthoCameraY: y };
}

export function hexToRgb(hex: string): Rgb {
  return [
    Number.parseInt(hex.slice(1, 3), 16) / 255,
    Number.parseInt(hex.slice(3, 5), 16) / 255,
    Number.parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

export interface MapLocks {
  environment: boolean;
  colors: boolean;
}

export const NO_MAP_LOCKS: MapLocks = { environment: false, colors: false };

export function mapLocks(mods: readonly string[], { enhancements }: ChromaEnvironmentData): MapLocks {
  const noodle = mods.includes('Noodle Extensions');
  const chroma = mods.includes('Chroma');
  const addsGeometry = enhancements.some(({ geometry }) => geometry !== undefined);
  return { environment: noodle || chroma, colors: noodle || (chroma && addsGeometry) };
}

export function settingsForMap(settings: ViewerSettings, locks: MapLocks): ViewerSettings {
  return {
    ...settings,
    ...(locks.environment && {
      preferReplayEnvironment: false,
      overrideEnvironment: false,
      dustParticles: DEFAULT_VIEWER_SETTINGS.dustParticles,
      fog: DEFAULT_VIEWER_SETTINGS.fog,
    }),
    ...(locks.colors && { preferReplayColors: false, customColors: false }),
  };
}

export function environmentForSettings(
  settings: Pick<ViewerSettings, 'preferReplayEnvironment' | 'overrideEnvironment' | 'environmentOverrideId'>,
  mapEnvironmentId: string,
  replayEnvironmentId: string | undefined,
) {
  if (settings.preferReplayEnvironment && replayEnvironmentId !== undefined) return replayEnvironmentId;
  return settings.overrideEnvironment ? settings.environmentOverrideId : mapEnvironmentId;
}

export function colorOverride(
  settings: ViewerSettings,
  mapScheme?: InfoColorScheme,
  replayMetadata?: ReplayMetadata,
): InfoColorScheme | undefined {
  const base = manualColorOverride(settings, mapScheme);
  return settings.preferReplayColors ? replayColorScheme(replayMetadata, base) : base;
}

function manualColorOverride(settings: ViewerSettings, mapScheme?: InfoColorScheme): InfoColorScheme | undefined {
  if (!settings.customColors) return mapScheme;
  const left = hexToRgb(settings.leftColor);
  const right = hexToRgb(settings.rightColor);
  return {
    name: 'ChroViewer custom',
    overrideNotes: true,
    leftNote: left,
    rightNote: right,
    obstacle: hexToRgb(settings.obstacleColor),
    overrideLights: true,
    supportsEnvironmentColorBoost: true,
    environmentLeft: hexToRgb(settings.environmentLeftColor),
    environmentRight: hexToRgb(settings.environmentRightColor),
    environmentWhite: hexToRgb(settings.environmentWhiteColor),
    environmentLeftBoost: hexToRgb(settings.environmentLeftBoostColor),
    environmentRightBoost: hexToRgb(settings.environmentRightBoostColor),
    environmentWhiteBoost: hexToRgb(settings.environmentWhiteBoostColor),
  };
}
