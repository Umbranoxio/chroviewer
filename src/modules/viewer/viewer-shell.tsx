import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';

import { useRouter, useSearch } from '@tanstack/react-router';
import {
  AlertCircle,
  Download,
  Eye,
  LoaderCircle,
  Menu,
  Pause,
  Play,
  RotateCcw,
  UsersRound,
  Volume2,
  X,
} from 'lucide-react';
import { useTranslations } from 'use-intl';

import { songBpmTimeToSeconds } from '../../core/beatmap/bpm';
import { difficultyRank } from '../../core/beatmap/info';
import { unlockSharedAudio } from '../../core/clock/song-clock';
import { isForcedLightshowMode, type LightshowMode } from '../../core/lighting/basic-light';
import { closestCut, cutAngleTolerance, cutSlice } from '../../core/replay/cut-slice';
import { buildReplayScoreTimeline } from '../../core/replay/scoring';
import { loadViewerSettings, orthoCameraPatch, orthoCameras, type ViewerSettings } from '../../core/viewer-settings';
import { environmentCatalog } from '../../renderer/environment/environment-catalog';
import { ClipPanel } from '../clip/clip-panel';
import { ClipHeader, ClipStage } from '../clip/clip-stage';
import { useClip } from '../clip/use-clip';
import { ChatPopups } from '../live/chat-popups';
import { LudusPlayState } from '../live/generated/proto/scoresaber/live/v1/common_pb';
import { WatchPartyPlaybackState } from '../live/generated/proto/scoresaber/live/v1/watch_party_pb';
import { LiveChatPanel } from '../live/live-chat-panel';
import type { LiveTarget } from '../live/live-types';
import { useLiveExperience } from '../live/use-live-experience';
import { PlayerIdentity } from '../replay/player-identity';
import { SettingsPanel, type SettingsTab } from '../settings/settings-panel';
import { SharePanel } from '../sharing/share-panel';
import { useWatchPartyExperience } from '../watch-party/use-watch-party-experience';
import { WatchPartyPanel } from '../watch-party/watch-party-panel';
import {
  applyWatchPartyViewerSettings,
  encodeWatchPartyViewerSettings,
  parseWatchPartyViewerSettings,
  preserveLocalWatchPartyViewerSettings,
} from '../watch-party/watch-party-viewer-settings';
import { CutMarker } from './components/cut-marker';
import { FpsCounter } from './components/fps-counter';
import { PlaybackFlash } from './components/playback-flash';
import { PlayerResult } from './components/player-result';
import { ReplayOrthoOverlay } from './components/replay-ortho-overlay';
import { SourcePicker } from './components/source-picker';
import { StageHeader } from './components/stage-header';
import { ViewerActions } from './components/viewer-actions';
import { ViewerDock } from './components/viewer-dock';
import { ViewerOverlay } from './components/viewer-overlay';
import { selectDifficultyRow } from './difficulty-rows';
import { toggleFullscreen } from './fullscreen';
import { useLoopCapture } from './loop-capture';
import { buildTimelineMarkers } from './timeline-markers';
import { buildTimelineNotes } from './timeline-notes';
import { TransportControls } from './transport/transport-controls';
import { scrollParent, useEmbedPlayback } from './use-embed-playback';
import { useSongTransport } from './use-song-transport';
import { useViewerControls } from './use-viewer-controls';
import { useViewerSession } from './use-viewer-session';
import { useViewerShare } from './use-viewer-share';
import { useViewerSources } from './use-viewer-sources';
import { difficultySearch } from './viewer-search';
import type { DockPanel, ViewerPanel } from './viewer-types';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

import { cn, type CssVars } from '@/lib/utils';

const swipeThreshold = 48;

export function ViewerShell() {
  const router = useRouter();
  const search = useSearch({ from: '/' });
  const t = useTranslations('viewer');
  const commonT = useTranslations('common');
  const partyT = useTranslations('watchParty');
  const partyActive = search.party !== undefined;
  const embedded = search.embed === true;
  const inFeed = search.feed === true;
  const stageRef = useRef<HTMLDivElement>(null);
  const [savedMuted] = useState(() => loadViewerSettings().masterMuted);
  const [settings, setSettings] = useState(() => {
    const saved = loadViewerSettings();
    return search.lightshow === 'full-lightshow' ? { ...saved, staticLights: false } : saved;
  });
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [partyViewerSettingsJson, setPartyViewerSettingsJson] = useState<string | null>(null);
  const partyViewerSettings = useMemo(
    () => (partyViewerSettingsJson === null ? null : parseWatchPartyViewerSettings(partyViewerSettingsJson)),
    [partyViewerSettingsJson],
  );
  const effectiveSettings = useMemo(
    () =>
      partyActive && partyViewerSettings !== null
        ? applyWatchPartyViewerSettings(settings, partyViewerSettings)
        : settings,
    [partyActive, partyViewerSettings, settings],
  );
  const effectiveSettingsRef = useRef(effectiveSettings);
  effectiveSettingsRef.current = effectiveSettings;
  const [error, setError] = useState('');
  const [lightshowMode, setLightshowMode] = useState<LightshowMode>(
    search.lightshow ?? (settings.staticLights ? 'static' : 'full'),
  );
  const lightshowModeRef = useRef(lightshowMode);
  const transport = useSongTransport({
    lightshowModeRef,
    settings,
    settingsRef,
  });
  const [activePanel, setActivePanel] = useState<ViewerPanel>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [chromeVisible, setChromeVisible] = useState(!inFeed);
  const [timelineHovered, setTimelineHovered] = useState(false);
  const [liveChatOpen, setLiveChatOpen] = useState(
    () => !settings.liveChatCollapsed && window.matchMedia('(min-width: 40rem)').matches,
  );
  const [chatHiddenAt, setChatHiddenAt] = useState(() => Date.now());
  const [, setLiveReplayRevision] = useState(0);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const liveChatInputRef = useRef<HTMLTextAreaElement>(null);
  const sources = useViewerSources({
    setError,
    setSettings,
    onClearViewer() {
      transport.clear();
      session.clearViewer();
    },
    onMapLoaded() {
      session.clearMapSelection();
    },
  });
  const mapSelectionRow = search.map === undefined ? undefined : selectDifficultyRow(sources.rows, search);
  const persistedSettings = useMemo(
    () => (inFeed ? { ...settings, masterMuted: savedMuted } : settings),
    [inFeed, savedMuted, settings],
  );
  const session = useViewerSession({
    lightshowModeRef,
    requestedMapRow: mapSelectionRow,
    skipInitialMenuEnvironment:
      search.map !== undefined ||
      search.scoreId !== undefined ||
      search.scoreIdBL !== undefined ||
      search.replayUrl !== undefined,
    setActivePanel,
    setError,
    setLightshowMode,
    setSettings,
    persistedSettings,
    settings: effectiveSettings,
    settingsRef: effectiveSettingsRef,
    sources,
    transport,
  });
  useEffect(() => {
    const infoDifficulty = mapSelectionRow?.infoDifficulty;
    if (infoDifficulty === undefined) return;
    const selection = difficultySearch(infoDifficulty);
    if (
      selection === undefined ||
      (search.difficulty === selection.difficulty && search.characteristic === selection.characteristic)
    )
      return;
    void router.navigate({ to: '/', search: { ...search, ...selection }, replace: true, resetScroll: false });
  }, [mapSelectionRow, router, search]);
  const liveTarget: LiveTarget | null =
    search.playerId === undefined
      ? null
      : {
          playerId: search.playerId,
          tournamentId: search.tournamentId,
          roomId: search.roomId,
          matchId: search.matchId,
          watcherPlayerId: search.watcherPlayerId,
          authToken: search.authToken,
        };
  const liveActive = liveTarget !== null;
  const remoteActive = liveActive || partyActive;
  const dockPanel: DockPanel | null = settingsOpen ? 'settings' : remoteActive && liveChatOpen ? 'chat' : null;
  const live = useLiveExperience({
    appendReplayHeightEvents: session.appendLiveReplayHeightEvents,
    appendReplayNoteEvents: (events) => {
      session.appendLiveReplayNoteEvents(events);
      setLiveReplayRevision((revision) => revision + 1);
    },
    hasLiveMap: (hash) => sources.hasLiveMap(hash),
    loadLiveReplay: (hash, replay, playerId) => sources.loadLiveReplay(hash, replay, playerId),
    selectedKey: session.selectedKey,
    target: liveTarget,
    transport,
  });
  const party = useWatchPartyExperience({
    partyPlayerId: search.party ?? null,
    session,
    setError,
    sources,
    transport,
  });
  const partyIsHost = party.selfCapabilities?.host === true;
  useEffect(() => {
    if (!partyActive) return;
    const previewUrl = document.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.content;
    if (previewUrl === undefined) return;
    const prefetch = document.createElement('link');
    prefetch.rel = 'prefetch';
    prefetch.as = 'image';
    prefetch.href = previewUrl;
    document.head.append(prefetch);
    return () => {
      prefetch.remove();
    };
  }, [partyActive, search.party]);
  useEffect(() => {
    const viewerSettings = party.serverState?.viewerSettings;
    if (!partyActive || viewerSettings?.schemaVersion !== 1) {
      setPartyViewerSettingsJson(null);
      return;
    }
    setPartyViewerSettingsJson(viewerSettings.json);
  }, [party.serverState?.viewerSettings, partyActive]);
  useEffect(() => {
    if (!partyActive || partyViewerSettings === null) return;
    session.applyAuthoritativeLightshowMode(partyViewerSettings.lightshowMode);
  }, [partyActive, partyViewerSettings?.lightshowMode]);
  useEffect(() => {
    if (!partyActive || !partyIsHost) return;
    const json = encodeWatchPartyViewerSettings(settings, lightshowMode);
    setPartyViewerSettingsJson(json);
    if (party.serverState?.viewerSettings?.schemaVersion === 1 && party.serverState.viewerSettings.json === json) {
      return;
    }
    const timeout = window.setTimeout(() => {
      party.setViewerSettings(json);
    }, 200);
    return () => {
      window.clearTimeout(timeout);
    };
  }, [lightshowMode, party.serverState?.viewerSettings, partyActive, partyIsHost, party.setViewerSettings, settings]);
  const partyMapMatchesSource =
    party.serverState?.map !== undefined &&
    sources.mapIdentity?.hash.toLowerCase() === party.serverState.map.hash.toLowerCase();
  const partyMapRevealed = partyIsHost || party.serverState?.mapRevealed === true;
  const partyMapVisible = !partyActive || (party.mapReady && partyMapRevealed);
  const partyAwaitingStart = party.mapReady && !partyMapRevealed;
  const showMapCard = sources.mapMeta !== null && (!partyActive || (partyMapMatchesSource && partyMapRevealed));
  useEffect(() => {
    const viewport = window.visualViewport;
    if (viewport === null) return;
    const visualViewport: VisualViewport = viewport;
    let animationFrame = 0;

    function updateViewport() {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = window.requestAnimationFrame(() => {
        const activeElement = document.activeElement;
        const editing =
          activeElement instanceof HTMLInputElement ||
          activeElement instanceof HTMLTextAreaElement ||
          (activeElement instanceof HTMLElement && activeElement.isContentEditable);
        const occludedBottom = Math.max(0, window.innerHeight - visualViewport.height - visualViewport.offsetTop);
        setKeyboardInset(editing && occludedBottom > 80 ? occludedBottom : 0);
      });
    }

    updateViewport();
    visualViewport.addEventListener('resize', updateViewport);
    visualViewport.addEventListener('scroll', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    document.addEventListener('focusin', updateViewport);
    document.addEventListener('focusout', updateViewport);
    return () => {
      window.cancelAnimationFrame(animationFrame);
      visualViewport.removeEventListener('resize', updateViewport);
      visualViewport.removeEventListener('scroll', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      document.removeEventListener('focusin', updateViewport);
      document.removeEventListener('focusout', updateViewport);
    };
  }, []);
  function changeDockPanel(panel: DockPanel | null) {
    if (dockPanel === 'chat' && panel !== 'chat') setChatHiddenAt(Date.now());
    setSettingsOpen(panel === 'settings');
    if (panel === 'settings' || !remoteActive) return;
    setLiveChatOpen(panel === 'chat');
    setSettings((current) => ({ ...current, liveChatCollapsed: panel !== 'chat' }));
  }

  function toggleDockPanel(panel: DockPanel) {
    setActivePanel(null);
    if (dockPanel !== panel) changeDockPanel(panel);
    else if (panel === 'settings') setSettingsOpen(false);
    else changeDockPanel(null);
  }

  function openSettingsTab(tab: SettingsTab) {
    setSettingsTab(tab);
    setActivePanel(null);
    changeDockPanel('settings');
  }

  useEffect(() => {
    if (!remoteActive) return;
    function openChat(event: KeyboardEvent) {
      if (event.key !== 'F8') return;
      event.preventDefault();
      setSettingsOpen(false);
      setLiveChatOpen(true);
      window.requestAnimationFrame(() => liveChatInputRef.current?.focus());
    }
    window.addEventListener('keydown', openChat, true);
    return () => {
      window.removeEventListener('keydown', openChat, true);
    };
  }, [remoteActive]);
  function updateSettings(patch: Partial<ViewerSettings>) {
    const previous = settingsRef.current;
    if (patch.hitsounds === true) transport.unlockHitsounds();
    if (!songAudible(previous) && songAudible({ ...previous, ...patch })) void transport.unlockAudio();
    setSettings((current) => ({ ...current, ...patch }));
  }

  const partyPlaying = party.serverState?.playbackState === WatchPartyPlaybackState.PLAYING;
  const partyHostReady = partyIsHost && party.connected && party.mapReady && party.status !== 'loading';
  function togglePartyPlayback() {
    if (partyPlaying) {
      party.pause();
      return;
    }
    void party.unlockAudio();
    party.start();
  }

  const clip = useClip({
    canvasRef: session.canvasRef,
    fileName: clipFileName(sources.replayPlayer?.name, sources.mapMeta?.title, session.selectedRow?.label),
    settings,
    songBpm: sources.songBpm,
    transport,
    viewerRef: session.viewerRef,
    onError: () => {
      setError(t('clip.failed'));
    },
  });
  const seekable = !remoteActive && !embedded && (!clip.active || clip.editing);
  function seekBeats(beats: number) {
    const clock = transport.clockRef.current;
    if (clip.active && clock !== null) {
      clip.seek(clock.currentTime() + songBpmTimeToSeconds(beats, sources.songBpm));
    } else transport.seekBeats(beats, sources.songBpm);
  }
  const [playbackFlash, setPlaybackFlash] = useState<{ id: number; playing: boolean } | null>(null);
  function togglePlayWithFlash() {
    const playing = transport.togglePlay();
    if (playing !== undefined) setPlaybackFlash((current) => ({ id: (current?.id ?? 0) + 1, playing }));
    return playing;
  }
  useViewerControls({
    activePanel,
    autoHide: settings.autoHide && !settingsOpen && !clip.active,
    chromeVisible,
    playing: transport.playing,
    setActivePanel,
    setChromeVisible,
    onEscape: settingsOpen
      ? () => {
          setSettingsOpen(false);
        }
      : clip.active
        ? clip.back
        : undefined,
    onSeekBeats: seekable
      ? (direction) => {
          seekBeats(direction * transport.beatStep);
        }
      : undefined,
    onToggleClip: seekable && !inFeed && session.selectedKey !== '' ? (clip.active ? clip.exit : enterClip) : undefined,
    onToggleHitsounds: () => {
      updateSettings({ hitsounds: !settingsRef.current.hitsounds });
    },
    onToggleLoop:
      seekable && !clip.active
        ? () => {
            transport.toggleLoop(sources.songBpm);
          }
        : undefined,
    onTogglePlay: seekable
      ? togglePlayWithFlash
      : partyHostReady
        ? () => {
            togglePartyPlayback();
            return undefined;
          }
        : undefined,
    onTrim: clip.editing
      ? (edge) => {
          clip.trim(edge, transport.clockRef.current?.currentTime() ?? 0);
        }
      : undefined,
  });

  function enterClip() {
    setActivePanel(null);
    setChromeVisible(true);
    clip.enter();
  }

  function seekByWheel(event: ReactWheelEvent) {
    if (!seekable || session.selectedKey === '' || event.deltaY === 0 || event.ctrlKey || event.metaKey) return;
    seekBeats(Math.sign(event.deltaY) * transport.beatStep * (settings.reverseTimelineScroll ? -1 : 1));
  }
  const selectedDifficulty = session.selectedRow?.difficulty ?? null;
  const replay = sources.replayRef.current;
  const markedCut = useMemo(
    () =>
      search.mark !== true || search.time === undefined || replay === null
        ? undefined
        : closestCut(replay.notes, search.time),
    [replay, search.mark, search.time],
  );
  const markReach = search.loop === undefined ? 0.25 : search.loop / 4;
  const cutSliceOverlay = useMemo(
    () =>
      markedCut === undefined || search.loop === undefined || search.slice !== true || replay === null
        ? null
        : cutSlice(markedCut, cutAngleTolerance(replay.metadata.modifiers)),
    [markedCut, replay, search.loop, search.slice],
  );
  const audioBlocked = liveActive ? live.audioBlocked : transport.audioBlocked;
  const { soundLocked } = useEmbedPlayback({
    transport,
    failed: error !== '',
    watchingLive: live.status === 'watching',
    difficulty: {
      label: session.selectedRow?.label ?? '',
      rank: difficultyRank(session.selectedRow?.infoDifficulty?.difficulty ?? ''),
    },
    stageRef,
    chatOpen: dockPanel !== null,
    controlsVisible: chromeVisible,
    controlsOpen: chromeVisible && (timelineHovered || activePanel !== null),
    onChatOpenChange: (open) => {
      changeDockPanel(open ? 'chat' : null);
    },
    onControlsVisibleChange: setChromeVisible,
    loadScore: sources.loadScore,
    preloadScores: sources.preloadScores,
    onMutedChange: (masterMuted) => {
      if (!masterMuted && settings.hitsounds) transport.unlockHitsounds();
      updateSettings({ masterMuted });
    },
    unlockAudio: liveActive ? live.unlockAudio : transport.unlockAudio,
  });
  const cutMarkerRef = useRef<HTMLDivElement>(null);
  useLoopCapture({
    enabled: embedded && search.loop !== undefined,
    looping: transport.looping,
    canvasRef: session.canvasRef,
    clockRef: transport.clockRef,
    viewerRef: session.viewerRef,
    markerRef: cutMarkerRef,
    cut: markedCut,
    reach: markReach,
    slice: cutSliceOverlay,
  });
  useEffect(() => {
    if (search.zoom === undefined) return;
    session.viewerRef.current?.view.setStaticReplayCameraFocus(search.zoom, markedCut?.cutPoint ?? null);
  }, [markedCut, search.zoom, session.viewerReady]);
  const replayNoteCount = replay?.notes.length ?? 0;
  const replayPauseCount = replay?.pauses.length ?? 0;
  const latestPauseDuration = replay?.pauses.at(-1)?.duration;
  const timelineMarkers = useMemo(
    () => buildTimelineMarkers(replay, selectedDifficulty, sources.songBpm, settings.showBookmarks),
    [
      latestPauseDuration,
      replay,
      replayNoteCount,
      replayPauseCount,
      selectedDifficulty,
      settings.showBookmarks,
      sources.songBpm,
    ],
  );
  const timelineNotes = useMemo(
    () => (session.mapData === null ? [] : buildTimelineNotes(session.mapData)),
    [session.mapData],
  );
  const scoreTimeline = useMemo(
    () => (replay === null || liveActive ? null : buildReplayScoreTimeline(replay)),
    [liveActive, replay],
  );
  function reportShareError() {
    setError(t('errors.copyShareLink'));
  }
  const share = useViewerShare({
    beatStep: transport.beatStep,
    lightshowMode,
    liveTarget: liveTarget ?? undefined,
    mapIdentity: sources.mapIdentity,
    partyPlayerId: search.party,
    playbackRate: transport.playbackRate,
    scoreId: sources.shareScoreId,
    scoreIdBL: sources.shareScoreIdBL,
    selectedDifficulty: mapSelectionRow?.infoDifficulty ?? session.selectedRow?.infoDifficulty,
    settings,
    songBpm: sources.songBpm,
    sourceLink: sources.sourceLink,
    onCopyError: reportShareError,
    time: transport.time,
  });
  const liveInterruption =
    live.status === 'connecting' || live.status === 'reconnecting'
      ? { icon: LoaderCircle, iconClassName: 'animate-spin', label: t('liveConnecting') }
      : live.status === 'loading'
        ? { icon: Download, iconClassName: '', label: t('liveDownloadingMap'), progress: sources.liveDownloadProgress }
        : live.status === 'buffering'
          ? { icon: LoaderCircle, iconClassName: 'animate-spin', label: t('liveBuffering') }
          : live.playState === LudusPlayState.PAUSED || live.status === 'paused'
            ? { icon: Pause, iconClassName: 'fill-current', label: t('livePaused') }
            : live.playState === LudusPlayState.IN_MENUS
              ? { icon: Menu, iconClassName: '', label: t('liveInMenus') }
              : null;
  const partyInterruption = !partyActive
    ? null
    : party.status === 'connecting'
      ? { icon: LoaderCircle, iconClassName: 'animate-spin', label: partyT('connecting') }
      : party.status === 'reconnecting'
        ? { icon: LoaderCircle, iconClassName: 'animate-spin', label: partyT('reconnecting') }
        : party.status === 'loading' || party.hostMapLoading
          ? {
              icon: Download,
              iconClassName: '',
              label: partyT('downloadingMap'),
              progress: sources.liveDownloadProgress,
            }
          : party.serverState?.map === undefined
            ? {
                icon: UsersRound,
                iconClassName: '',
                label: partyT(partyIsHost ? 'hostNeedsMap' : 'waitingForHostMap'),
              }
            : partyAwaitingStart
              ? { icon: UsersRound, iconClassName: '', label: partyT('waitingForHostStart') }
              : null;
  const sourcePickerVisible =
    sources.mapMeta === null && !remoteActive && !sources.sourceLoading && !session.environmentLoading;
  const playbackOverlay = remoteActive
    ? null
    : sources.sourceLoading
      ? {
          icon: Download,
          iconClassName: '',
          label:
            sources.sourceDownload?.kind === 'scoresaber' || sources.sourceDownload?.kind === 'replay'
              ? t('downloadingReplay')
              : t('liveDownloadingMap'),
          progress: sources.sourceDownload?.progress ?? null,
        }
      : session.difficultyLoading
        ? { icon: LoaderCircle, iconClassName: '', label: t('difficultyLoading') }
        : session.environmentLoading
          ? { icon: LoaderCircle, iconClassName: 'animate-spin', label: t('environmentLoading') }
          : session.selectedKey !== '' && (transport.ended || !transport.started)
            ? {
                icon: transport.ended ? RotateCcw : Play,
                iconClassName: transport.ended ? '' : 'fill-current',
                label: commonT(transport.ended ? 'replay' : 'play'),
                onAction: transport.togglePlay,
              }
            : null;
  const shellStyle: CssVars<'--keyboard-inset'> = { '--keyboard-inset': `${keyboardInset}px` };
  const transportVisible = !embedded && session.selectedKey !== '' && partyMapVisible;
  const hiddenMessages = (liveActive ? live.messages : party.messages).filter(
    (message) => dockPanel !== 'chat' && Number(message.createdAtUnixMs) > chatHiddenAt,
  );
  const stagePressRef = useRef<{ chromeVisible: boolean; clientY: number } | null>(null);

  function pressStage(event: ReactPointerEvent) {
    stagePressRef.current =
      event.button === 0 && activePanel === null ? { chromeVisible, clientY: event.clientY } : null;
  }

  function releaseStage(event: ReactPointerEvent) {
    const press = stagePressRef.current;
    stagePressRef.current = null;
    if (press === null || !transportVisible) return;
    const swiped = press.clientY - event.clientY;
    if (inFeed && event.pointerType !== 'mouse' && Math.abs(swiped) > swipeThreshold) {
      scrollParent(swiped);
      return;
    }
    if (event.pointerType !== 'mouse') setChromeVisible(!press.chromeVisible);
    else if (seekable) togglePlayWithFlash();
  }

  const player = liveActive ? (
    live.player !== null && (
      <>
        <PlayerIdentity player={live.player} />
        {live.viewerCount !== null && (
          <span className="text-muted-foreground flex items-center gap-1 text-xs tabular-nums">
            <Eye className="size-3.5" aria-hidden="true" />
            {t('viewers', { count: live.viewerCount })}
          </span>
        )}
      </>
    )
  ) : partyActive || sources.replayPlayer === null ? null : (
    <>
      <PlayerIdentity player={sources.replayPlayer} platform={session.leaderboardPlatform} />
      {scoreTimeline !== null && <PlayerResult timeline={scoreTimeline} />}
    </>
  );

  return (
    <main
      className="flex size-full overflow-hidden bg-black pb-(--keyboard-inset) max-sm:flex-col"
      style={shellStyle}
      onDragOver={(event) => {
        event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        if (!remoteActive && !clip.active) void sources.loadFiles([...event.dataTransfer.files]);
      }}
    >
      <div
        ref={stageRef}
        className={cn(
          '@container/stage relative min-h-0 min-w-0 flex-1 overflow-hidden',
          !chromeVisible && 'cursor-none',
          clip.active && 'flex flex-col',
        )}
      >
        {clip.active && <ClipHeader title={sources.mapMeta?.title ?? ''} onClose={clip.exit} />}
        <ClipStage clip={clip}>
          <canvas
            ref={session.canvasRef}
            className={cn(
              'absolute inset-0 size-full transition-filter-transform duration-500',
              sourcePickerVisible && 'scale-[1.01] blur-2xs',
              inFeed && 'touch-none',
              !partyIsHost && !partyMapVisible && 'invisible',
            )}
            onPointerDown={pressStage}
            onPointerUp={releaseStage}
            onDoubleClick={toggleFullscreen}
            onWheel={
              inFeed
                ? (event) => {
                    scrollParent(event.deltaY);
                  }
                : seekByWheel
            }
          />
          {markedCut !== undefined && session.selectedKey !== '' && (
            <CutMarker
              clockRef={transport.clockRef}
              cut={markedCut}
              markerRef={cutMarkerRef}
              reach={markReach}
              slice={cutSliceOverlay}
              viewerRef={session.viewerRef}
            />
          )}

          {replay !== null &&
            session.selectedKey !== '' &&
            !isForcedLightshowMode(lightshowMode) &&
            partyMapVisible &&
            orthoCameras(settings).map((camera, index) => (
              <ReplayOrthoOverlay
                key={index}
                camera={camera}
                label={t('orthoCamera', { number: index + 1 })}
                overlayRef={(element) => {
                  session.orthoOverlaysRef.current[index] = element;
                }}
                onChange={(next) => {
                  updateSettings(orthoCameraPatch(index, next));
                }}
              />
            ))}
        </ClipStage>

        {liveActive && liveInterruption !== null && <ViewerOverlay {...liveInterruption} />}
        {partyInterruption !== null && (
          <ViewerOverlay {...partyInterruption} className={partyAwaitingStart ? 'bg-black' : undefined} />
        )}
        {playbackOverlay !== null && !clip.active && <ViewerOverlay {...playbackOverlay} />}
        {settings.showFps && !clip.active && (
          <FpsCounter
            belowActions={chromeVisible && !embedded}
            clockRef={transport.clockRef}
            replay={replay}
            viewerRef={session.viewerRef}
          />
        )}
        {playbackFlash !== null && <PlaybackFlash key={playbackFlash.id} playing={playbackFlash.playing} />}

        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          multiple
          accept=".dat,.bsor,.json,.zip,.ogg,.egg,.wav,.mp3"
          onChange={(event) => {
            void sources.loadFiles([...(event.currentTarget.files ?? [])]);
            event.currentTarget.value = '';
          }}
        />

        <SourcePicker
          choices={sources.sourceChoices}
          input={sources.sourceInput}
          visible={sourcePickerVisible}
          onChoose={(choice) => {
            sources.loadLookup(choice);
          }}
          onAboutClick={() => {
            setActivePanel('about');
          }}
          onInputChange={sources.setSourceInput}
          onOpenFiles={() => {
            fileInputRef.current?.click();
          }}
          onSubmit={(source) => {
            sources.loadSource(source);
          }}
        />

        {!embedded && !inFeed && search.header !== false && !clip.active && (showMapCard || player) && (
          <StageHeader
            compactOnMobile={dockPanel !== null}
            coverUrl={sources.coverUrl}
            difficultyReadOnly={partyActive}
            leaderboardPlatform={session.leaderboardPlatform}
            leaderboardUrl={session.leaderboardUrl}
            map={showMapCard ? sources.mapMeta : null}
            mapIdentity={sources.mapIdentity}
            mapVisible={settings.keepMapInfoVisible}
            options={session.difficultyOptions}
            player={player}
            selectedKey={mapSelectionRow?.key ?? session.selectedKey}
            visible={chromeVisible}
            onBack={() => {
              void router.navigate({ to: '/', search: {}, replace: true, reloadDocument: true });
            }}
            onCopyError={() => {
              setError(t('errors.copyMapInfo'));
            }}
            onSelectDifficulty={(key) => {
              const row = sources.rows.find((candidate) => candidate.key === key);
              if (row !== undefined && search.map === undefined) {
                void session.openDifficulty(row);
                return;
              }
              const infoDifficulty = row?.infoDifficulty;
              const selection = infoDifficulty === undefined ? undefined : difficultySearch(infoDifficulty);
              if (selection === undefined) return;
              void router.navigate({ to: '/', search: { ...search, ...selection }, resetScroll: false });
            }}
          />
        )}

        {!embedded && (!clip.active || clip.editing) && (
          <ViewerActions
            className={inFeed ? '@max-2xl/stage:hidden' : undefined}
            aboutTriggerVisible={!sourcePickerVisible}
            dockPanel={dockPanel}
            hasChat={remoteActive}
            panel={activePanel}
            sharePanel={
              showMapCard || partyActive ? (
                <SharePanel share={share} time={transport.time} onCopyError={reportShareError} />
              ) : null
            }
            unreadMessages={hiddenMessages.length}
            visible={chromeVisible || clip.active}
            onPanelChange={setActivePanel}
            onToggleDock={toggleDockPanel}
          />
        )}

        {clip.window !== null && (
          <ClipPanel
            clip={clip}
            colors={session.noteColors}
            markers={timelineMarkers}
            notes={timelineNotes}
            songBpm={sources.songBpm}
            transport={transport}
            window={clip.window}
          />
        )}

        {transportVisible && !clip.active && (
          <TransportControls
            colors={session.noteColors}
            hasReplay={replay !== null}
            hostPlayback={
              partyIsHost
                ? {
                    canPlay: partyHostReady,
                    canStop: partyHostReady && party.serverState?.playbackState !== WatchPartyPlaybackState.STOPPED,
                    playing: partyPlaying,
                    onStop: party.stop,
                    onToggle: togglePartyPlayback,
                  }
                : null
            }
            lightshowMode={lightshowMode}
            lightshowReadOnly={partyActive && !partyIsHost}
            markers={timelineMarkers}
            mode={partyActive ? 'party' : liveActive ? 'live' : 'playback'}
            notes={timelineNotes}
            panel={activePanel}
            scoreTimeline={scoreTimeline}
            settings={settings}
            songBpm={sources.songBpm}
            timelineCopied={share.timelineCopied}
            timelineShareEnabled={share.supportsTime}
            transport={transport}
            visible={chromeVisible}
            onClip={inFeed ? undefined : enterClip}
            onCopyTimeline={share.copyTimeline}
            onLightshowModeChange={session.changeLightshowMode}
            onOpenSettings={openSettingsTab}
            onPanelOpenChange={(panel, open) => {
              setActivePanel((current) => (open ? panel : current === panel ? null : current));
            }}
            onSettingsChange={updateSettings}
            onTimelineHoverChange={setTimelineHovered}
            onWheelSeek={seekByWheel}
          />
        )}

        {!embedded && remoteActive && (
          <ChatPopups
            messages={hiddenMessages}
            className={inFeed ? (chromeVisible ? 'bottom-76' : 'bottom-44') : undefined}
          />
        )}

        {(inFeed ? soundLocked : audioBlocked) && (
          <Button
            className={cn('absolute left-1/2 z-40 -translate-x-1/2', inFeed ? 'top-30 h-10 w-40' : 'bottom-36')}
            radius="full"
            elevation="xl"
            onClick={() => {
              void unlockSharedAudio();
              void (liveActive ? live.unlockAudio() : partyActive ? party.unlockAudio() : transport.unlockAudio());
            }}
          >
            <Volume2 data-icon="inline-start" />
            {t('clickToUnmute')}
          </Button>
        )}

        {error !== '' && (
          <Alert
            className="absolute bottom-36 left-1/2 z-50 w-[min(34rem,calc(100%-1.5rem))] -translate-x-1/2"
            aria-live="assertive"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="text-destructive size-4 shrink-0" />
              {error}
            </span>
            {partyActive && party.canRetryMap && (
              <Button variant="outline" size="sm" onClick={party.retryMap}>
                {partyT('retry')}
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('dismissError')}
              onClick={() => {
                setError('');
              }}
            >
              <X />
            </Button>
          </Alert>
        )}
      </div>

      {!embedded && (
        <ViewerDock
          chat={
            liveActive ? (
              <LiveChatPanel
                inputRef={liveChatInputRef}
                live={live}
                open={dockPanel === 'chat'}
                playerId={liveTarget.playerId}
              />
            ) : partyActive ? (
              <WatchPartyPanel
                inputRef={liveChatInputRef}
                open={dockPanel === 'chat'}
                party={party}
                onLeave={() => {
                  void router.navigate({ to: '/', search: {}, replace: true });
                }}
              />
            ) : null
          }
          panel={clip.exporting ? null : dockPanel}
          settings={
            <SettingsPanel
              defaultJump={session.defaultJump}
              environments={environmentCatalog}
              hasReplay={replay !== null}
              hasScoreSaberReplay={replay !== null && session.leaderboardPlatform === 'scoresaber'}
              isMapPreview={session.selectedKey !== '' && replay === null}
              canOverrideMap={session.canOverrideMap}
              locks={session.locks}
              overridesMap={session.overridesMap}
              settings={partyActive && !partyIsHost ? effectiveSettings : settings}
              tab={settingsTab}
              onChange={(nextSettings) => {
                setSettings((current) =>
                  partyActive && !partyIsHost
                    ? preserveLocalWatchPartyViewerSettings(current, nextSettings)
                    : nextSettings,
                );
              }}
              onOverridesMapChange={session.changeOverridesMap}
              onTabChange={setSettingsTab}
            />
          }
          onPanelChange={changeDockPanel}
        />
      )}
    </main>
  );
}

function clipFileName(player: string | undefined, title: string | undefined, difficulty: string | undefined) {
  const name = [player, title, difficulty].filter((part) => part !== undefined && part !== '').join(' - ');
  return name.replaceAll(/[\\/:*?"<>|]/g, '').trim() || 'ChroViewer clip';
}

function songAudible(settings: ViewerSettings) {
  return !settings.masterMuted && !settings.songMuted && settings.masterVolume > 0 && settings.songVolume > 0;
}
