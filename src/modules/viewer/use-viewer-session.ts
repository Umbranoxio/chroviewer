import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Result } from 'better-result';
import { useTranslations } from 'use-intl';

import { secondsToSongBpmTime, songBpmTimeToSeconds } from '../../core/beatmap/bpm';
import { difficultyRank, effectiveNoteJumpSpeed, type InfoDifficulty } from '../../core/beatmap/info';
import type { Difficulty } from '../../core/beatmap/types';
import { buildHitsoundEvents } from '../../core/clock/hitsounds';
import { DEFAULT_COLORS } from '../../core/colors';
import { isForcedLightshowMode, type LightshowMode } from '../../core/lighting/basic-light';
import { applyReplayHeightEvents, buildMapRenderData, type MapRenderData } from '../../core/placement/map-render-data';
import { hitScoreVisualizerForSettings } from '../../core/replay/replay-display';
import type { ReplayHeightEvent, ReplayNoteEvent } from '../../core/replay/types';
import { createSpawnProvider } from '../../core/spawn/variable-njs';
import {
  colorOverride,
  environmentForSettings,
  mapLocks,
  NO_MAP_LOCKS,
  settingsForMap,
  saveViewerSettings,
  type ViewerSettings,
} from '../../core/viewer-settings';
import { resolveEnvironmentId } from '../../renderer/environment/environment-catalog';
import { EnvironmentLoadAborted, type EnvironmentLoadFailure } from '../../renderer/environment/environment-error';
import { scoreSaberPPCurveQueryOptions } from '../../sources/scoresaber/queries';
import { selectDifficultyRow } from './difficulty-rows';
import type { HandColors } from './timeline-notes';
import type { SongTransport } from './use-song-transport';
import type { PendingSharedView } from './use-viewer-file-source';
import { useViewerRenderer } from './use-viewer-renderer';
import type { useViewerSources } from './use-viewer-sources';
import { difficultySearch } from './viewer-search';
import type { ActiveSelection, DifficultyRow, ViewerPanel } from './viewer-types';

type ViewerSources = ReturnType<typeof useViewerSources>;

interface ViewerSessionOptions {
  lightshowModeRef: RefObject<LightshowMode>;
  requestedMapRow?: DifficultyRow;
  skipInitialMenuEnvironment: boolean;
  setActivePanel: Dispatch<SetStateAction<ViewerPanel>>;
  setError: (message: string) => void;
  setLightshowMode: Dispatch<SetStateAction<LightshowMode>>;
  setSettings: Dispatch<SetStateAction<ViewerSettings>>;
  persistedSettings: ViewerSettings;
  settings: ViewerSettings;
  settingsRef: RefObject<ViewerSettings>;
  sources: Pick<
    ViewerSources,
    | 'audioDataRef'
    | 'pendingSharedViewRef'
    | 'replayRef'
    | 'replaySaber'
    | 'rows'
    | 'scoreSaberLeaderboards'
    | 'beatLeaderLeaderboards'
    | 'songBpm'
    | 'shareScoreIdBL'
  >;
  transport: Pick<
    SongTransport,
    'clear' | 'clockRef' | 'load' | 'play' | 'seek' | 'setHitsoundEvents' | 'setPlaybackRate' | 'startLoop'
  >;
}

export function useViewerSession({
  lightshowModeRef,
  requestedMapRow,
  skipInitialMenuEnvironment,
  setActivePanel,
  setError,
  setLightshowMode,
  setSettings,
  persistedSettings,
  settings,
  settingsRef,
  sources,
  transport,
}: ViewerSessionOptions) {
  const t = useTranslations('viewer');
  const navigate = useNavigate({ from: '/' });
  const activeSelectionRef = useRef<ActiveSelection | null>(null);
  const selectionRequestRef = useRef(0);
  const selectionGenerationRef = useRef(0);
  const [difficultyLoading, setDifficultyLoading] = useState(false);
  const [selectedRow, setSelectedRow] = useState<(DifficultyRow & { difficulty: Difficulty }) | null>(null);
  const [overridesMap, setOverridesMap] = useState(false);
  const [mapData, setMapData] = useState<MapRenderData | null>(null);
  const [noteColors, setNoteColors] = useState<HandColors>({
    left: DEFAULT_COLORS.leftNote,
    right: DEFAULT_COLORS.rightNote,
  });
  const { canvasRef, environmentLoading, orthoOverlaysRef, viewerReady, viewerRef } = useViewerRenderer({
    activeSelectionRef,
    clockRef: transport.clockRef,
    lightshowModeRef,
    replayRef: sources.replayRef,
    replaySaber: sources.replaySaber,
    settings,
    settingsRef,
    skipInitialMenuEnvironment,
    setError,
  });

  useEffect(() => {
    saveViewerSettings(persistedSettings);
  }, [persistedSettings]);

  useEffect(() => {
    viewerRef.current?.lifecycle.setRenderScale(settings.renderScale);
  }, [settings.renderScale]);

  useEffect(() => {
    viewerRef.current?.lifecycle.setFpsCap(settings.fpsCap);
  }, [settings.fpsCap]);

  useEffect(() => {
    viewerRef.current?.view.setScreenDisplacementEffects(settings.screenDisplacementEffects);
  }, [settings.screenDisplacementEffects]);

  useEffect(() => {
    viewerRef.current?.view.setCutParticles(settings);
  }, [settings.slashParticles, settings.explosionParticles]);

  const selectedKey = selectedRow?.key ?? '';
  const selectedInfo = selectedRow?.infoDifficulty;
  const selectedLocks =
    selectedRow?.infoDifficulty === undefined
      ? NO_MAP_LOCKS
      : mapLocks(selectedRow.infoDifficulty.mods, selectedRow.difficulty.chromaEnvironment);
  const locks = overridesMap ? NO_MAP_LOCKS : selectedLocks;
  const { dustParticles, fog } = settingsForMap(settings, locks);

  useEffect(() => {
    viewerRef.current?.view.setDustParticles(dustParticles);
    viewerRef.current?.view.setFog(fog);
  }, [dustParticles, fog, viewerReady]);

  useEffect(() => {
    viewerRef.current?.view.setCameraNoise(settings.cameraNoise);
  }, [settings.cameraNoise]);

  useEffect(() => {
    viewerRef.current?.view.setPreviewNotesLookAtPlayer(settings.previewNotesLookAtPlayer);
  }, [settings.previewNotesLookAtPlayer]);

  useEffect(() => {
    viewerRef.current?.view.setPreviewHitNotes(settings.previewHitNotes);
  }, [settings.previewHitNotes]);

  useEffect(() => {
    viewerRef.current?.view.setPreviewHitLine(settings.previewHitLine);
  }, [settings.previewHitLine]);

  useEffect(() => {
    viewerRef.current?.view.setShowHitboxes(settings.showHitboxes);
  }, [settings.showHitboxes]);

  useEffect(() => {
    viewerRef.current?.view.setNoteScale(settings.noteScale);
  }, [settings.noteScale]);

  useEffect(() => {
    viewerRef.current?.view.setWallVisibility(settings.wallVisibility);
  }, [settings.wallVisibility]);

  useEffect(() => {
    const mode: LightshowMode = settings.staticLights ? 'static' : 'full';
    if (isForcedLightshowMode(lightshowModeRef.current) && mode === 'full') return;
    lightshowModeRef.current = mode;
    setLightshowMode(mode);
    viewerRef.current?.view.setLightshowMode(mode);
  }, [settings.staticLights]);

  useEffect(() => {
    viewerRef.current?.view.setReplayCameraSettings(settings);
  }, [
    settings.showHeadset,
    settings.showHud,
    settings.orthoCameraEnabled,
    settings.orthoCameraView,
    settings.secondOrthoCameraEnabled,
    settings.secondOrthoCameraView,
    settings.replayCamera,
    settings.replayCameraSmoothing,
    settings.replayCameraSmoothingSpeed,
    settings.replayCameraFov,
    settings.previewCameraDistance,
    settings.fixedCameraDistance,
    settings.replayCameraXOffset,
    settings.replayCameraYOffset,
    settings.replayCameraDepthOffset,
    settings.replayCameraXRotation,
    settings.replayCameraYRotation,
    settings.replayCameraZRotation,
    settings.replayCameraForceUpright,
  ]);

  useEffect(() => {
    viewerRef.current?.view.setReplaySaberSettings(settings);
  }, [
    settings.showSabers,
    settings.saberScale,
    settings.saberBladeLength,
    settings.saberBladeWidth,
    settings.saberTipWidth,
    settings.saberHiltLength,
    settings.saberHiltWidth,
    settings.saberRingCount,
    settings.showSaberTrails,
    settings.saberTrailDuration,
    settings.saberTrailWidth,
    settings.saberTrailBrightness,
    settings.saberXOffset,
    settings.saberYOffset,
    settings.saberZOffset,
    settings.saberXRotation,
    settings.saberYRotation,
    settings.saberZRotation,
  ]);

  useEffect(() => {
    viewerRef.current?.view.setHitScoreVisualizer(hitScoreVisualizerForSettings(settings, sources.replayRef.current));
  }, [settings.overrideHsvProfile, settings.preferReplayHsvProfile, settings.hsvProfile]);

  useEffect(() => {
    const active = activeSelectionRef.current;
    const view = viewerRef.current?.view;
    if (active === null || view === undefined) return;
    view.refreshMapColors(
      colorOverride(settingsForMap(settings, active.locks), active.mapColorScheme, sources.replayRef.current?.metadata),
    );
    setNoteColors(view.noteColors);
  }, [
    settings.preferReplayColors,
    settings.customColors,
    settings.leftColor,
    settings.rightColor,
    settings.obstacleColor,
    settings.environmentLeftColor,
    settings.environmentRightColor,
    settings.environmentWhiteColor,
    settings.environmentLeftBoostColor,
    settings.environmentRightBoostColor,
    settings.environmentWhiteBoostColor,
    overridesMap,
  ]);

  useEffect(() => {
    const active = activeSelectionRef.current;
    if (skipInitialMenuEnvironment && active === null) return;
    const nextEnvironmentId = resolveEnvironmentId(
      active === null
        ? settings.overrideEnvironment
          ? settings.environmentOverrideId
          : 'BigMirrorEnvironment'
        : environmentForSettings(
            settingsForMap(settings, active.locks),
            active.mapEnvironmentId,
            active.replayEnvironmentId,
          ),
    );
    if (active?.environmentId === nextEnvironmentId) return;
    void selectEnvironment(nextEnvironmentId);
  }, [
    settings.preferReplayEnvironment,
    settings.overrideEnvironment,
    settings.environmentOverrideId,
    overridesMap,
    skipInitialMenuEnvironment,
  ]);

  function reportEnvironmentError(error: EnvironmentLoadFailure) {
    if (EnvironmentLoadAborted.is(error)) return;
    setError(`${t('errors.failedEnvironment')}: ${error.message}`);
  }

  function buildRowData(
    difficulty: Difficulty,
    infoDifficulty: InfoDifficulty,
    jumpDistance: number,
    legacyNoodleV2Semantics?: boolean,
  ) {
    const replay = sources.replayRef.current;
    return buildMapRenderData(difficulty, {
      noteJumpSpeed: effectiveNoteJumpSpeed(infoDifficulty),
      noteStartBeatOffset: infoDifficulty.noteStartBeatOffset,
      songBpm: sources.songBpm,
      legacyNoodleV2Semantics,
      recordedJumpDistance: jumpDistance > 0 ? jumpDistance : replay?.metadata.jumpDistance,
      leftHanded: replay?.metadata.leftHanded,
      replayNotes: replay?.notes,
      initialPlayerHeight: replay?.metadata.initialHeight,
      replayHeights: replay?.heights,
      environmentRemoval: infoDifficulty.environmentRemoval,
      modifiers: replay?.metadata.modifiers,
    });
  }

  async function selectDifficulty(row: DifficultyRow, initialBeat = 0) {
    const requestId = ++selectionRequestRef.current;
    setDifficultyLoading(false);
    const viewer = viewerRef.current;
    if (
      viewer === null ||
      row.difficulty === undefined ||
      row.infoDifficulty === undefined ||
      row.environmentId === undefined
    )
      return;
    const mapEnvironmentId = row.environmentId;
    setError('');
    if (sources.replayRef.current !== null && row.replayMatch !== true) {
      setError(t('errors.selectReplayDifficulty'));
      return;
    }

    setDifficultyLoading(true);
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0);
    });
    if (requestId !== selectionRequestRef.current) return;

    let difficulty = row.difficulty;
    if ('load' in difficulty) {
      const result = await Result.tryPromise({
        try: difficulty.load,
        catch: (cause) => (cause instanceof Error ? cause.message : String(cause)),
      });
      if (requestId !== selectionRequestRef.current) return;
      if (result.isErr()) {
        setDifficultyLoading(false);
        setError(`${t('errors.failedMap')}: ${result.error}`);
        if (row === requestedMapRow && selectedInfo !== undefined) {
          const previous = difficultySearch(selectedInfo);
          void navigate({ search: (search) => ({ ...search, ...previous }), replace: true, resetScroll: false });
        }
        return;
      }
      difficulty = result.value;
    }
    const rowLocks = mapLocks(row.infoDifficulty.mods, difficulty.chromaEnvironment);
    const mapSettings = settingsForMap(settings, rowLocks);
    const environmentId = resolveEnvironmentId(
      environmentForSettings(mapSettings, mapEnvironmentId, row.replayEnvironmentId),
    );
    const environment = viewer.view.setEnvironment(environmentId, difficulty.chromaEnvironment);
    const { jumpDistance } = settingsRef.current;
    const data = buildRowData(difficulty, row.infoDifficulty, jumpDistance, row.legacyNoodleV2Semantics);
    const hitsoundEvents = buildHitsoundEvents([...data.notes, ...data.chainLinks], sources.songBpm);
    const replayEnd = sources.replayRef.current?.poses.at(-1)?.time ?? 0;
    const fallbackDuration = Math.max(songBpmTimeToSeconds(data.endBeat, sources.songBpm) + 1, replayEnd);
    const clockPromise =
      transport.clockRef.current === null
        ? transport.load({
            audioData: sources.audioDataRef.current,
            fallbackDuration,
            hitsoundEvents,
            onAudioDecodeError() {
              setError(t('errors.audioDecode'));
            },
            shouldCommit() {
              return requestId === selectionRequestRef.current;
            },
            songBpm: sources.songBpm,
            volume: settings.masterMuted || settings.songMuted ? 0 : settings.masterVolume * settings.songVolume,
          })
        : null;
    const environmentResult = await environment;
    if (environmentResult.isErr()) {
      if (requestId >= selectionGenerationRef.current) reportEnvironmentError(environmentResult.error);
      if (requestId === selectionRequestRef.current) {
        if (clockPromise !== null) transport.clear();
        setDifficultyLoading(false);
      }
      return;
    }
    if (requestId < selectionGenerationRef.current) return;
    selectionGenerationRef.current = requestId;
    viewer.view.setLightshowMode(lightshowModeRef.current);

    activeSelectionRef.current = {
      data,
      jumpDistance,
      environmentId,
      mapEnvironmentId,
      replayEnvironmentId: row.replayEnvironmentId,
      locks: rowLocks,
      mapColorScheme: row.colorScheme,
    };

    const currentReplayHeights = sources.replayRef.current?.heights ?? [];
    applyReplayHeightEvents(data, currentReplayHeights.slice(data.replayHeights.length));
    viewer.view.setBeatSource(() => initialBeat);
    viewer.view.setMap(data, colorOverride(mapSettings, row.colorScheme, sources.replayRef.current?.metadata));
    viewer.view.setReplay(
      sources.replayRef.current,
      hitScoreVisualizerForSettings(settings, sources.replayRef.current),
    );
    viewer.view.setReplayCameraSettings(settings);
    setOverridesMap(false);
    setMapData(data);
    setNoteColors(viewer.view.noteColors);
    setActivePanel(null);

    let clock = transport.clockRef.current;
    if (clockPromise !== null) {
      clock = await clockPromise;
    } else {
      transport.setHitsoundEvents(hitsoundEvents);
    }
    if (clock === null || requestId !== selectionGenerationRef.current) {
      if (requestId === selectionRequestRef.current) setDifficultyLoading(false);
      return;
    }

    viewer.view.setSongDuration(clock.duration);
    viewer.view.setBeatSource(() => clock.currentBeat());
    setSelectedRow({ ...row, difficulty });
    if (requestId === selectionRequestRef.current) setDifficultyLoading(false);
    return true;
  }

  async function selectEnvironment(nextEnvironmentId: string) {
    const viewer = viewerRef.current;
    if (viewer === null) return;
    setError('');
    const active = activeSelectionRef.current;
    const result = await viewer.view.setEnvironment(nextEnvironmentId, active?.data.chromaEnvironment);
    if (result.isErr()) {
      reportEnvironmentError(result.error);
      return;
    }
    if (active !== null) {
      active.environmentId = nextEnvironmentId;
      viewer.view.refreshMapColors(
        colorOverride(
          settingsForMap(settingsRef.current, active.locks),
          active.mapColorScheme,
          sources.replayRef.current?.metadata,
        ),
      );
      setNoteColors(viewer.view.noteColors);
    }
  }

  async function openDifficulty(row: DifficultyRow, pending: PendingSharedView = {}) {
    const time = pending.time ?? songBpmTimeToSeconds(pending.beat ?? 0, sources.songBpm);
    const selected = await selectDifficulty(row, secondsToSongBpmTime(time, sources.songBpm));
    if (!selected || transport.clockRef.current === null) return;
    transport.seek(time);
    if (pending.speed !== undefined) transport.setPlaybackRate(pending.speed);
    if (pending.loop !== undefined) transport.startLoop(time, pending.loop);
    else if (pending.autoplay === true) transport.play({ autoplay: true });
  }

  useEffect(() => {
    const pending = sources.pendingSharedViewRef.current;
    if (
      !viewerReady ||
      (pending === null && requestedMapRow === undefined) ||
      sources.rows.length === 0 ||
      sources.songBpm <= 0
    )
      return;
    const row =
      requestedMapRow ??
      sources.rows.find((candidate) => sources.replayRef.current !== null && candidate.replayMatch === true) ??
      selectDifficultyRow(sources.rows);
    if (row === undefined || (pending === null && row.key === selectedKey && !difficultyLoading)) return;
    sources.pendingSharedViewRef.current = null;
    void openDifficulty(row, pending ?? undefined);
  }, [requestedMapRow, sources.rows, sources.songBpm, viewerReady]);

  useEffect(() => {
    const active = activeSelectionRef.current;
    const difficulty = selectedRow?.difficulty;
    const { jumpDistance } = settings;
    if (
      active === null ||
      active.jumpDistance === jumpDistance ||
      difficulty === undefined ||
      selectedInfo === undefined
    )
      return;
    const timeout = window.setTimeout(() => {
      const view = viewerRef.current?.view;
      if (view === undefined || activeSelectionRef.current !== active) return;
      const data = buildRowData(difficulty, selectedInfo, jumpDistance, selectedRow?.legacyNoodleV2Semantics);
      active.data = data;
      active.jumpDistance = jumpDistance;
      view.setMap(
        data,
        colorOverride(
          settingsForMap(settingsRef.current, active.locks),
          active.mapColorScheme,
          sources.replayRef.current?.metadata,
        ),
      );
      setMapData(data);
    }, 100);
    return () => {
      window.clearTimeout(timeout);
    };
  }, [settings.jumpDistance, selectedRow]);

  function clearViewer() {
    selectionGenerationRef.current = ++selectionRequestRef.current;
    activeSelectionRef.current = null;
    setDifficultyLoading(false);
    setSelectedRow(null);
    setMapData(null);
    viewerRef.current?.view.clear();
  }

  function changeOverridesMap(next: boolean) {
    const active = activeSelectionRef.current;
    if (active === null) return;
    active.locks = next ? NO_MAP_LOCKS : selectedLocks;
    setOverridesMap(next);
  }

  function clearMapSelection() {
    setSelectedRow(null);
  }

  function changeLightshowMode(mode: LightshowMode, updateSettings = true) {
    lightshowModeRef.current = mode;
    setLightshowMode(mode);
    viewerRef.current?.view.setLightshowMode(mode);
    if (updateSettings && mode !== 'none') {
      setSettings((current) => ({ ...current, staticLights: mode === 'static' }));
    }
  }

  function applyAuthoritativeLightshowMode(mode: LightshowMode) {
    changeLightshowMode(mode, false);
  }

  function appendLiveReplayNoteEvents(events: ReplayNoteEvent[]) {
    viewerRef.current?.view.appendReplayNoteEvents(events);
  }

  function appendLiveReplayHeightEvents(events: ReplayHeightEvent[]) {
    viewerRef.current?.view.appendReplayHeightEvents(events);
  }

  const difficultyOptions = sources.rows.map((row) => ({
    key: row.key,
    label: row.label,
    disabled: row.difficulty === undefined || (sources.replayRef.current !== null && row.replayMatch !== true),
    difficulty: row.infoDifficulty?.difficulty ?? '',
  }));
  const defaultJump =
    selectedInfo === undefined
      ? undefined
      : createSpawnProvider(
          [],
          effectiveNoteJumpSpeed(selectedInfo),
          selectedInfo.noteStartBeatOffset,
          sources.songBpm,
          sources.replayRef.current?.metadata.jumpDistance,
        ).stateAt(0);
  const selectedCharacteristic = sources.replayRef.current?.metadata.characteristic || selectedInfo?.characteristic;
  const selectedGameMode =
    selectedCharacteristic === undefined
      ? null
      : selectedCharacteristic.startsWith('Solo')
        ? selectedCharacteristic
        : `Solo${selectedCharacteristic}`;
  const isBeatLeaderReplay =
    sources.shareScoreIdBL !== null || sources.replayRef.current?.metadata.version.includes('BeatLeader') === true;
  const leaderboardPlatform: 'scoresaber' | 'beatleader' = isBeatLeaderReplay ? 'beatleader' : 'scoresaber';
  const leaderboard =
    selectedInfo === undefined || selectedGameMode === null
      ? undefined
      : (isBeatLeaderReplay ? sources.beatLeaderLeaderboards : sources.scoreSaberLeaderboards).find(
          (candidate) =>
            candidate.difficulty === difficultyRank(selectedInfo.difficulty) &&
            candidate.gameMode.toLowerCase() === selectedGameMode.toLowerCase(),
        );
  const ppLeaderboardId =
    isBeatLeaderReplay || sources.replayRef.current === null || leaderboard === undefined
      ? undefined
      : Number(leaderboard.id);
  const { data: ppCurve = null } = useQuery(scoreSaberPPCurveQueryOptions(ppLeaderboardId, settings.ppCounter));

  useEffect(() => {
    viewerRef.current?.view.setPPCurve(ppCurve);
  }, [ppCurve, viewerReady]);

  const leaderboardUrl =
    leaderboard === undefined
      ? null
      : isBeatLeaderReplay
        ? `https://beatleader.com/leaderboard/global/${leaderboard.id}`
        : `https://scoresaber.com/leaderboard/${leaderboard.id}`;

  return {
    canvasRef,
    appendLiveReplayHeightEvents,
    appendLiveReplayNoteEvents,
    applyAuthoritativeLightshowMode,
    canOverrideMap: selectedLocks.environment,
    changeLightshowMode,
    changeOverridesMap,
    clearMapSelection,
    clearViewer,
    defaultJump,
    locks,
    difficultyOptions,
    difficultyLoading,
    environmentLoading,
    leaderboardUrl,
    leaderboardPlatform,
    mapData,
    noteColors,
    openDifficulty,
    orthoOverlaysRef,
    overridesMap,
    selectDifficulty,
    selectedKey,
    selectedRow,
    viewerReady,
    viewerRef,
  };
}
