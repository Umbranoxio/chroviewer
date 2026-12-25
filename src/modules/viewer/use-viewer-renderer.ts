import { useEffect, useRef, useState, type RefObject } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'use-intl';

import type { SongClock } from '../../core/clock/song-clock';
import type { LightshowMode } from '../../core/lighting/basic-light';
import { hitScoreVisualizerForSettings } from '../../core/replay/replay-display';
import type { Replay } from '../../core/replay/types';
import { colorOverride, settingsForMap, type ViewerSettings } from '../../core/viewer-settings';
import { resolveEnvironmentId } from '../../renderer/environment/environment-catalog';
import { EnvironmentLoadAborted } from '../../renderer/environment/environment-error';
import type { MapView } from '../../renderer/map-view';
import type { RendererLifecycle } from '../../renderer/renderer-lifecycle';
import type { ReplaySaber } from '../../sources/scoresaber/replay-saber';
import { saberModelQueryOptions } from '../../sources/scoresaber/sabers';
import type { ActiveSelection } from './viewer-types';

export interface ViewerHandle {
  view: MapView;
  lifecycle: RendererLifecycle;
}

interface ViewerRendererOptions {
  activeSelectionRef: RefObject<ActiveSelection | null>;
  clockRef: RefObject<SongClock | null>;
  lightshowModeRef: RefObject<LightshowMode>;
  replayRef: RefObject<Replay | null>;
  replaySaber: ReplaySaber | null;
  settings: ViewerSettings;
  settingsRef: RefObject<ViewerSettings>;
  skipInitialMenuEnvironment: boolean;
  setError: (message: string) => void;
}

export function useViewerRenderer({
  activeSelectionRef,
  clockRef,
  lightshowModeRef,
  replayRef,
  replaySaber,
  settings,
  settingsRef,
  skipInitialMenuEnvironment,
  setError,
}: ViewerRendererOptions) {
  const t = useTranslations('viewer');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const orthoOverlaysRef = useRef<(HTMLButtonElement | null)[]>([]);
  const viewerRef = useRef<ViewerHandle | null>(null);
  const initialEnvironmentLoadedRef = useRef(false);
  const [environmentLoading, setEnvironmentLoading] = useState(true);
  const [viewerReady, setViewerReady] = useState(false);

  const played = settings.customSaberId === '' ? replaySaber : null;
  const pickedId = ['', 'default'].includes(settings.customSaberId) ? null : settings.customSaberId;
  const saberId = played?.saberId ?? pickedId;
  const trailSaberId = played?.trail?.saberId ?? null;
  const customSaber = useQuery(saberModelQueryOptions(saberId));
  const trailSaber = useQuery(saberModelQueryOptions(trailSaberId === saberId ? null : trailSaberId));

  useEffect(() => {
    if (!viewerReady) return;
    const asset = customSaber.data;
    if (asset === undefined) {
      viewerRef.current?.view.setCustomSaber(null);
      return;
    }
    const { length = 1, width = 1, trail } = played ?? {};
    const trailAsset = trail?.saberId === saberId ? asset : (trailSaber.data ?? null);
    viewerRef.current?.view.setCustomSaber({
      asset,
      length,
      width,
      trail: trail && (trailSaber.isLoading ? null : { ...trail, asset: trailAsset }),
    });
  }, [customSaber.data, played, saberId, trailSaber.data, trailSaber.isLoading, viewerReady]);

  useEffect(() => {
    if (customSaber.error !== null) setError(t('errors.customSaber'));
  }, [customSaber.error, setError, t]);

  useEffect(() => {
    const effect = new AbortController();
    let cleanup: (() => void) | null = null;

    async function initialize() {
      const [{ MapView }, { RendererLifecycle }] = await Promise.all([
        import('../../renderer/map-view'),
        import('../../renderer/renderer-lifecycle'),
      ]);
      const canvas = canvasRef.current;
      if (effect.signal.aborted || canvas === null) return;
      const active = activeSelectionRef.current;
      const lifecycle = new RendererLifecycle();
      lifecycle.attach(canvas);
      lifecycle.setRenderScale(settings.renderScale);
      lifecycle.setFpsCap(settingsRef.current.fpsCap);
      const finishInitialEnvironmentLoad = () => {
        if (initialEnvironmentLoadedRef.current) return;
        initialEnvironmentLoadedRef.current = true;
        setEnvironmentLoading(false);
      };
      const view = new MapView(
        { mirrorQuality: settings.graphicsQuality, noteReflectionQuality: settings.noteReflectionQuality },
        finishInitialEnvironmentLoad,
        (index) => orthoOverlaysRef.current[index] ?? null,
      );
      lifecycle.setView(view);
      if (active === null && !skipInitialMenuEnvironment) {
        view.startMenuLightshow(Math.floor(Math.random() * 0x1_0000_0000));
      } else {
        view.setLightshowMode(active === null ? 'static' : lightshowModeRef.current);
      }
      view.setReplayCameraSettings(settings);
      view.setReplaySaberSettings(settingsRef.current);
      view.setScreenDisplacementEffects(settingsRef.current.screenDisplacementEffects);
      view.setCutParticles(settingsRef.current);
      view.setCameraNoise(settingsRef.current.cameraNoise);
      view.setPreviewHitNotes(settingsRef.current.previewHitNotes);
      view.setPreviewHitLine(settingsRef.current.previewHitLine);
      view.setShowHitboxes(settingsRef.current.showHitboxes);
      view.setNoteScale(settingsRef.current.noteScale);
      view.setWallVisibility(settingsRef.current.wallVisibility);
      view.setPreviewNotesLookAtPlayer(settingsRef.current.previewNotesLookAtPlayer);
      viewerRef.current = { view, lifecycle };
      setViewerReady(true);
      cleanup = () => {
        setViewerReady(false);
        viewerRef.current = null;
        view.dispose();
        lifecycle.dispose();
      };

      const initialLoad = !initialEnvironmentLoadedRef.current;
      if (initialLoad && skipInitialMenuEnvironment && active === null) {
        finishInitialEnvironmentLoad();
        return;
      }
      if (initialLoad) setEnvironmentLoading(true);
      const environmentResult = await view.setEnvironment(
        active?.environmentId ??
          resolveEnvironmentId(
            settingsRef.current.overrideEnvironment
              ? settingsRef.current.environmentOverrideId
              : 'BigMirrorEnvironment',
          ),
        active?.data.chromaEnvironment,
      );
      if (viewerRef.current?.view !== view) return;
      if (environmentResult.isErr() && !EnvironmentLoadAborted.is(environmentResult.error)) {
        finishInitialEnvironmentLoad();
        const fallback = initialLoad ? t('errors.failedEnvironment') : t('errors.failedQualityRebuild');
        setError(`${fallback}: ${environmentResult.error.message}`);
      }

      const clock = clockRef.current;
      if (active === null || clock === null) return;
      const mapSettings = settingsForMap(settingsRef.current, active.usesChromaOrNoodle);
      view.setMap(active.data, colorOverride(mapSettings, active.mapColorScheme, replayRef.current?.metadata));
      view.setReplay(replayRef.current, hitScoreVisualizerForSettings(settingsRef.current, replayRef.current));
      view.setBeatSource(() => clock.currentBeat());
    }

    queueMicrotask(() => {
      void initialize();
    });

    return () => {
      effect.abort();
      cleanup?.();
      cleanup = null;
    };
  }, [settings.graphicsQuality, settings.noteReflectionQuality]);

  return { canvasRef, environmentLoading, orthoOverlaysRef, viewerReady, viewerRef };
}
