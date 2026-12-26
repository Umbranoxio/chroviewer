import * as z from 'zod/mini';

import {
  DEFAULT_VIEWER_SETTINGS,
  sanitizeViewerSettings,
  viewerSettingsPatchSchema,
  type ViewerSettings,
} from './viewer-settings';

export type ShareSettingsCategory = 'general' | 'graphics' | 'cosmetics' | 'camera';
export type SharedViewerSettings = Partial<ViewerSettings>;

interface SharedCategory {
  name: ShareSettingsCategory;
  code: string;
  settings: [keyof ViewerSettings, string][];
}

const sharedCategories: SharedCategory[] = [
  {
    name: 'general',
    code: 'g',
    settings: [
      ['hitsounds', 'hs'],
      ['ppCounter', 'pp'],
      ['previewHitNotes', 'hn'],
      ['previewHitLine', 'hl'],
      ['showHitboxes', 'hb'],
      ['noteScale', 'ns'],
      ['jumpDistance', 'jd'],
      ['wallVisibility', 'wv'],
      ['previewNotesLookAtPlayer', 'lp'],
    ],
  },
  {
    name: 'graphics',
    code: 'q',
    settings: [
      ['graphicsQuality', 'gq'],
      ['noteReflectionQuality', 'nq'],
      ['screenDisplacementEffects', 'sd'],
      ['slashParticles', 'sp'],
      ['explosionParticles', 'xp'],
      ['dustParticles', 'dp'],
      ['fog', 'fg'],
      ['cameraNoise', 'cn'],
      ['renderScale', 'rs'],
      ['staticLights', 'sl'],
    ],
  },
  {
    name: 'cosmetics',
    code: 'c',
    settings: [
      ['preferReplayColors', 'pc'],
      ['preferReplayEnvironment', 'pe'],
      ['overrideEnvironment', 'oe'],
      ['environmentOverrideId', 'ei'],
      ['customColors', 'cc'],
      ['leftColor', 'lc'],
      ['rightColor', 'rc'],
      ['obstacleColor', 'oc'],
      ['environmentLeftColor', 'el'],
      ['environmentRightColor', 'er'],
      ['environmentWhiteColor', 'ew'],
      ['environmentLeftBoostColor', 'bl'],
      ['environmentRightBoostColor', 'br'],
      ['environmentWhiteBoostColor', 'bw'],
      ['showSabers', 'ss'],
      ['saberScale', 'sc'],
      ['saberBladeLength', 'kl'],
      ['saberBladeWidth', 'kw'],
      ['saberTipWidth', 'kt'],
      ['saberHiltLength', 'jl'],
      ['saberHiltWidth', 'jw'],
      ['saberRingCount', 'jr'],
      ['showSaberTrails', 'st'],
      ['saberTrailDuration', 'td'],
      ['saberTrailWidth', 'tw'],
      ['saberTrailBrightness', 'tb'],
      ['saberXOffset', 'sx'],
      ['saberYOffset', 'sy'],
      ['saberZOffset', 'sz'],
      ['saberXRotation', 'ux'],
      ['saberYRotation', 'uy'],
      ['saberZRotation', 'uz'],
    ],
  },
  {
    name: 'camera',
    code: 'v',
    settings: [
      ['showHeadset', 'hm'],
      ['showHud', 'hu'],
      ['orthoCameraEnabled', 'op'],
      ['orthoCameraView', 'ov'],
      ['orthoCameraX', 'ox'],
      ['orthoCameraY', 'oy'],
      ['secondOrthoCameraEnabled', 'tp'],
      ['secondOrthoCameraView', 'tv'],
      ['secondOrthoCameraX', 'tx'],
      ['secondOrthoCameraY', 'ty'],
      ['replayCamera', 'rm'],
      ['replayCameraSmoothing', 'ms'],
      ['replayCameraSmoothingSpeed', 'mr'],
      ['replayCameraFov', 'fv'],
      ['previewCameraDistance', 'pd'],
      ['fixedCameraDistance', 'fd'],
      ['replayCameraXOffset', 'vx'],
      ['replayCameraYOffset', 'vy'],
      ['replayCameraDepthOffset', 'vz'],
      ['replayCameraXRotation', 'wx'],
      ['replayCameraYRotation', 'wy'],
      ['replayCameraZRotation', 'wz'],
      ['replayCameraForceUpright', 'fu'],
    ],
  },
];

const settingsByCode = new Map(sharedCategories.flatMap(({ settings }) => settings.map(([key, code]) => [code, key])));

export function settingsForShareCategories(
  settings: ViewerSettings,
  categories: readonly ShareSettingsCategory[],
): SharedViewerSettings | undefined {
  if (categories.length === 0) return undefined;
  return Object.fromEntries(
    sharedCategories
      .filter(({ name }) => categories.includes(name))
      .flatMap((category) => category.settings.map(([key]) => [key, settings[key]])),
  );
}

export function encodeSharedSettings(shared: SharedViewerSettings) {
  const complete = sharedCategories.filter(({ settings }) => settings.every(([key]) => shared[key] !== undefined));
  const values = sharedCategories.flatMap((category) =>
    category.settings.flatMap(([key, code]) => {
      const value = shared[key];
      if (value === undefined || (complete.includes(category) && value === DEFAULT_VIEWER_SETTINGS[key])) return [];
      return [`${code}${encodeValue(value)}`];
    }),
  );
  return [complete.map(({ code }) => code).join(''), ...values].join('_');
}

export function decodeSharedSettings(text: string): SharedViewerSettings {
  const [complete = '', ...values] = text.split('_');
  const defaults = sharedCategories
    .filter(({ code }) => complete.includes(code))
    .flatMap(({ settings }) => settings.map(([key]) => [key, DEFAULT_VIEWER_SETTINGS[key]]));
  const changes = values.flatMap((value) => {
    const key = settingsByCode.get(value.slice(0, 2));
    return key === undefined ? [] : [[key, decodeValue(DEFAULT_VIEWER_SETTINGS[key], value.slice(2))]];
  });
  return z.parse(viewerSettingsPatchSchema, Object.fromEntries([...defaults, ...changes]));
}

export function applySharedViewerSettings(settings: ViewerSettings, shared: SharedViewerSettings) {
  return sanitizeViewerSettings({ ...settings, ...shared });
}

type SettingValue = ViewerSettings[keyof ViewerSettings];

function encodeValue(value: SettingValue) {
  if (value === true) return '1';
  if (value === false) return '0';
  return String(Number.isFinite(value) ? Number(Number(value).toFixed(4)) : value).replace('#', '');
}

function decodeValue(fallback: SettingValue, text: string) {
  if (fallback === true || fallback === false) return text === '1';
  if (Number.isFinite(fallback)) return Number(text);
  return String(fallback).startsWith('#') ? `#${text}` : text;
}
