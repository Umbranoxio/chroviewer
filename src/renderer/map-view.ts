import { Result } from 'better-result';
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  PerspectiveCamera,
  Scene,
  Vector3,
  type Camera,
  type WebGLRenderer,
} from 'three';

import { HeckBaseProviderRuntime } from '../core/animation/base-provider';
import { songBpmTimeToSeconds } from '../core/beatmap/bpm';
import type { InfoColorScheme } from '../core/beatmap/info';
import type { ChromaEnvironmentData } from '../core/chroma-environment';
import { DEFAULT_COLORS, resolveColorScheme, type ColorScheme, type Rgb } from '../core/colors';
import { isForcedLightshowMode, type LightshowMode } from '../core/lighting/basic-light';
import { sampleNoodlePlayerTrack } from '../core/noodle-runtime';
import { applyReplayHeightEvents, applyReplayNoteEvents, type MapRenderData } from '../core/placement/map-render-data';
import type { HitScoreVisualizerConfig } from '../core/replay/hit-score-visualizer';
import type { PPCurve } from '../core/replay/pp';
import type { Replay, ReplayHeightEvent, ReplayNoteEvent, ReplayVector3 } from '../core/replay/types';
import {
  DEFAULT_REPLAY_CAMERA_SETTINGS,
  type CutParticleSettings,
  type ReplayCameraSettings,
  type ReplaySaberSettings,
  orthoCameras,
  type OrthoCamera,
  type WallVisibility,
} from '../core/viewer-settings';
import { BloomfogPipeline } from './bloomfog/pipeline';
import { fixedCameraPosition, GAMEPLAY_CAMERA_FAR, MAIN_MENU_CAMERA_DISTANCE } from './camera';
import {
  EnvironmentLoadAborted,
  environmentLoadFailure,
  type EnvironmentLoadFailure,
} from './environment/environment-error';
import { loadEnvironment } from './environment/environment-loader';
import { DUST_PARTICLES, FOG_PARTICLES } from './environment/environment-particle-systems';
import type { LoadedEnvironment } from './environment/environment-runtime';
import { visibleInHierarchy } from './environment/environment-scene-builder';
import { EnvironmentLightRuntime } from './map/environment-light-runtime';
import { MapObjectRenderer } from './map/map-object-renderer';
import { NoodlePlayerTransform } from './map/noodle-player-transform';
import { createMirrorMaterial, createSkyboxMaterial } from './materials/scene-materials';
import { collectMirrorConsumers, visibleMirrorRegion } from './mirror/mirror-consumers';
import {
  AFTER_SCREEN_DISPLACEMENT_LAYER,
  MAIN_ONLY_LAYER,
  PlanarMirror,
  SCREEN_DISPLACEMENT_LAYER,
} from './mirror/planar-mirror';
import { PostBloomPipeline } from './post-bloom/pipeline';
import { DEFAULT_QUALITY } from './quality';
import type { RenderView } from './renderer-lifecycle';
import { CutParticles } from './replay/cut-particles';
import { hudTextSyncing } from './replay/hud/primitives';
import { ReplayOrthographicOverlay } from './replay/orthographic-overlay';
import { ReplayView, type ShownCustomSaber } from './replay/replay-view';

function fullscreenTriangle() {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return geometry;
}

function rgba([red, green, blue]: Rgb) {
  return [red, green, blue, 1];
}

const fullScreenRegion = { minX: 0, minY: 0, maxX: 1, maxY: 1 };

export class MapView implements RenderView {
  private readonly scene = new Scene();
  private instanceCamera: Camera | null = null;
  private readonly camera = new PerspectiveCamera(
    DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraFov,
    1,
    0.1,
    GAMEPLAY_CAMERA_FAR,
  );
  private readonly projectedPoint = new Vector3();
  private readonly playerCameraRoot = new Group();
  private readonly playerCameraHead = new Group();
  private readonly noodlePlayerTransform = new NoodlePlayerTransform();
  private readonly mapRoot = new Group();
  private readonly baseProviders = new HeckBaseProviderRuntime(
    (name, beat) => this.baseProvider(name, beat),
    (beat) => songBpmTimeToSeconds(beat, this.data?.songBpm ?? 120),
  );

  private readonly pipeline = new BloomfogPipeline();
  private readonly postBloom = new PostBloomPipeline();
  private readonly mirror: PlanarMirror;
  private readonly skybox = new Mesh(fullscreenTriangle(), createSkyboxMaterial(this.pipeline.fogUniforms));
  private readonly replayView: ReplayView;
  private readonly replayOrthographicOverlay = new ReplayOrthographicOverlay();
  private readonly mapObjects: MapObjectRenderer;
  private readonly cutParticles = new CutParticles();
  private readonly environmentLights = new EnvironmentLightRuntime();
  private environment: LoadedEnvironment | null = null;
  private environmentMirrorConsumers: Mesh[] = [];
  private environmentRequest: {
    id: string;
    chromaEnvironment?: ChromaEnvironmentData;
    controller: AbortController;
    result: Promise<Result<void, EnvironmentLoadFailure>>;
  } | null = null;

  private lightshowMode: LightshowMode = 'full';
  private colors: ColorScheme = DEFAULT_COLORS;
  private songDuration = 0;
  private menuLightshowSeed: number | null = null;
  private orthoViews: OrthoCamera['view'][] = [];
  private screenDisplacementEffects = true;
  private dustParticles = true;
  private fog = true;

  private data: MapRenderData | null = null;
  private beatSource: () => number = () => 0;

  constructor(
    quality = DEFAULT_QUALITY,
    private readonly onEnvironmentLoadSettled: () => void = () => undefined,
    private readonly orthoOverlayElement: (index: number) => HTMLElement | null = () => null,
  ) {
    this.mirror = new PlanarMirror(quality, 6, 400);
    this.camera.position.set(...fixedCameraPosition(DEFAULT_REPLAY_CAMERA_SETTINGS.previewCameraDistance));
    this.scene.matrixAutoUpdate = false;
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.onBeforeRender = (_renderer, _scene, camera) => {
      if (this.instanceCamera === camera || !this.environment?.root.visible) return;
      this.environment.syncInstancedMeshes(camera);
      this.instanceCamera = camera;
    };
    this.camera.layers.enable(MAIN_ONLY_LAYER);
    this.camera.layers.enable(SCREEN_DISPLACEMENT_LAYER);
    this.camera.layers.enable(AFTER_SCREEN_DISPLACEMENT_LAYER);
    this.playerCameraHead.add(this.camera);
    this.playerCameraRoot.add(this.playerCameraHead);
    this.scene.add(this.playerCameraRoot);

    const fog = this.pipeline.fogUniforms;
    this.mapObjects = new MapObjectRenderer(
      this.mapRoot,
      fog,
      this.postBloom.screenDisplacementTexture,
      this.camera,
      quality.noteReflectionQuality,
    );

    this.skybox.frustumCulled = false;
    this.skybox.renderOrder = -1000;
    this.scene.add(this.skybox);

    this.mirror.mesh.material = createMirrorMaterial(fog, this.mirror.reflectionTexture);
    this.mirror.mesh.position.set(0, 0, -150);
    this.mirror.mesh.visible = false;
    this.scene.add(this.mirror.mesh);

    this.mapRoot.add(this.cutParticles.root);
    this.scene.add(this.mapRoot);
    this.replayView = new ReplayView(
      this.camera,
      fog,
      this.environmentLights.directionalLights,
      this.postBloom.screenGrab,
      () => {
        this.mirror.updateMaterials(this.scene);
      },
    );
    this.scene.add(this.replayView.hudRoot);
    this.scene.add(this.replayView.root);
    this.mirror.updateMaterials(this.scene);
  }

  setEnvironment(id: string, chromaEnvironment?: ChromaEnvironmentData): Promise<Result<void, EnvironmentLoadFailure>> {
    if (this.environment?.data.id === id && this.environment.chromaEnvironment === chromaEnvironment) {
      this.environmentRequest?.controller.abort();
      this.environmentRequest = null;
      return Promise.resolve(Result.ok(undefined));
    }
    if (this.environmentRequest?.id === id && this.environmentRequest.chromaEnvironment === chromaEnvironment) {
      return this.environmentRequest.result;
    }
    this.environmentRequest?.controller.abort();
    const controller = new AbortController();
    const result = this.loadAndApplyEnvironment(id, controller, chromaEnvironment);
    this.environmentRequest = { id, chromaEnvironment, controller, result };
    return result;
  }

  private async loadAndApplyEnvironment(
    id: string,
    controller: AbortController,
    chromaEnvironment?: ChromaEnvironmentData,
  ): Promise<Result<void, EnvironmentLoadFailure>> {
    const loadResult = await Result.tryPromise({
      try: () =>
        loadEnvironment(
          id,
          {
            fog: this.pipeline.fogUniforms,
            reflectionTexture: this.mirror.reflectionTexture,
            sceneDepth: this.postBloom.sceneDepth,
            directionalLights: {
              directions: { value: this.environmentLights.directionalLights.directions },
              colors: { value: this.environmentLights.directionalLights.colors },
              positions: { value: this.environmentLights.directionalLights.positions },
              radii: { value: this.environmentLights.directionalLights.radii },
            },
            songTime: this.environmentLights.songTime,
          },
          controller.signal,
          chromaEnvironment,
        ),
      catch: (cause) => environmentLoadFailure(id, cause),
    });
    if (loadResult.isErr()) {
      if (this.environmentRequest?.controller === controller) {
        this.environmentRequest = null;
        this.onEnvironmentLoadSettled();
      }
      return Result.err(loadResult.error);
    }

    const environment = loadResult.value;
    if (controller.signal.aborted || this.environmentRequest?.controller !== controller) {
      environment.dispose();
      return Result.err(
        new EnvironmentLoadAborted({
          environmentId: id,
          message: `environment ${id} load was cancelled`,
        }),
      );
    }
    if (this.environment !== null) {
      this.scene.remove(this.environment.root);
      this.environment.dispose();
    }
    this.environment = environment;
    this.environmentRequest = null;
    this.environmentMirrorConsumers = collectMirrorConsumers(environment.root);
    this.scene.add(environment.root);
    this.updateEnvironmentParticles();
    this.environmentLights.setEnvironment(environment);
    this.mirror.updateMaterials(this.scene);
    this.pipeline.setFogParams(environment.data.fogParams);
    const hasCustomEnvironment =
      chromaEnvironment !== undefined &&
      (Object.keys(chromaEnvironment.materials).length > 0 ||
        chromaEnvironment.enhancements.length > 0 ||
        chromaEnvironment.animations.length > 0 ||
        chromaEnvironment.componentAnimations.length > 0 ||
        chromaEnvironment.fogTrackEvents.length > 0);
    this.pipeline.setBackgroundGradient(hasCustomEnvironment ? null : environment.backgroundGradient);
    this.onEnvironmentLoadSettled();
    return Result.ok(undefined);
  }

  setBeatSource(source: () => number) {
    this.beatSource = source;
  }

  startMenuLightshow(seed: number) {
    const startedAt = performance.now();
    this.menuLightshowSeed = seed;
    this.beatSource = () => (performance.now() - startedAt) / 500;
    this.replayView.setPreviewCameraDistanceOverride(MAIN_MENU_CAMERA_DISTANCE);
    this.environmentLights.setMenuLightshow(seed);
  }

  setLightshowMode(mode: LightshowMode) {
    this.lightshowMode = mode;
    this.environmentLights.setLightshowMode(mode);
    const forced = isForcedLightshowMode(mode);
    this.mapRoot.visible = !forced;
    this.replayView.setLightshowMode(mode);
    this.mapObjects.invalidate();
  }

  clear() {
    this.clearMap();
    this.setSongDuration(null);
    this.setReplay(null);
    if (this.menuLightshowSeed !== null) this.startMenuLightshow(this.menuLightshowSeed);
  }

  setReplay(replay: Replay | null, hitScoreVisualizer?: HitScoreVisualizerConfig | null) {
    this.replayView.setReplay(replay, hitScoreVisualizer);
    this.baseProviders.reset();
    this.mapObjects.invalidate();
  }

  setHitScoreVisualizer(hitScoreVisualizer: HitScoreVisualizerConfig | null) {
    this.replayView.setHitScoreVisualizer(hitScoreVisualizer);
  }

  setPPCurve(curve: PPCurve | null) {
    this.replayView.setPPCurve(curve);
  }

  setSongDuration(duration: number | null) {
    this.songDuration = duration ?? 0;
    this.replayView.setSongDuration(duration);
  }

  appendReplayNoteEvents(events: ReplayNoteEvent[]) {
    if (this.data !== null && events.length > 0) {
      applyReplayNoteEvents(this.data, events);
      this.mapObjects.invalidate();
      this.cutParticles.setMap(this.data);
    }
    this.replayView.refreshTimeline();
  }

  appendReplayHeightEvents(events: ReplayHeightEvent[]) {
    if (this.data === null || events.length === 0) return;
    applyReplayHeightEvents(this.data, events);
    this.mapObjects.invalidate();
  }

  setReplayCameraSettings(settings: ReplayCameraSettings) {
    this.orthoViews = orthoCameras(settings).map(({ view }) => view);
    this.replayView.setCameraSettings(settings);
  }

  setCustomSaber(shown: ShownCustomSaber | null) {
    this.replayView.setCustomSaber(shown);
  }

  setReplaySaberSettings(settings: ReplaySaberSettings) {
    this.replayView.setSaberSettings(settings);
  }

  setScreenDisplacementEffects(enabled: boolean) {
    this.screenDisplacementEffects = enabled;
    this.postBloom.setScreenDisplacementEnabled(enabled);
    this.mapObjects.setScreenDisplacementEffects(enabled);
  }

  setCutParticles(settings: CutParticleSettings) {
    this.cutParticles.setSettings(settings);
  }

  setDustParticles(enabled: boolean) {
    this.dustParticles = enabled;
    this.updateEnvironmentParticles();
  }

  setFog(enabled: boolean) {
    this.fog = enabled;
    this.updateEnvironmentParticles();
  }

  private updateEnvironmentParticles() {
    for (const particles of this.environment?.particles ?? []) {
      if (particles.name === DUST_PARTICLES) particles.visible = this.dustParticles;
      if (particles.name === FOG_PARTICLES) particles.visible = this.fog;
    }
  }

  setCameraNoise(enabled: boolean) {
    this.postBloom.setCameraNoise(enabled);
  }

  setPreviewNotesLookAtPlayer(enabled: boolean) {
    this.mapObjects.setPreviewNotesLookAtPlayer(enabled);
  }

  setPreviewHitNotes(enabled: boolean) {
    this.mapObjects.setPreviewHitNotes(enabled);
  }

  setShowHitboxes(enabled: boolean) {
    this.mapObjects.setShowHitboxes(enabled);
  }

  setNoteScale(scale: number) {
    this.mapObjects.setNoteScale(scale);
  }

  setWallVisibility(visibility: WallVisibility) {
    this.mapObjects.setWallVisibility(visibility);
  }

  setPreviewHitLine(enabled: boolean) {
    this.mapObjects.setPreviewHitLine(enabled);
  }

  setMap(data: MapRenderData, override?: InfoColorScheme) {
    this.replayView.setPreviewCameraDistanceOverride(null);
    this.clearMap();
    this.data = data;
    this.replayView.setMapHasNotes(data.notes.length > 0);
    this.replayView.setNoodleTrailLocalSpace(data.noodle.localSpaceSaberTrail);

    const colors = this.resolveMapColors(override);
    this.colors = colors;
    this.baseProviders.reset();
    this.environmentLights.setMap(data, colors);
    this.replayView.setColors(colors);
    this.mapObjects.setMap(data, colors);
    this.cutParticles.setMap(data);
    this.mirror.updateMaterials(this.scene);
  }

  get noteColors() {
    return { left: this.colors.leftNote, right: this.colors.rightNote };
  }

  refreshMapColors(override?: InfoColorScheme) {
    if (this.data === null) return;
    const colors = this.resolveMapColors(override);
    this.colors = colors;
    this.baseProviders.reset();
    this.environmentLights.setColors(colors);
    this.replayView.setColors(colors);
    this.mapObjects.setColors(colors);
  }

  private resolveMapColors(override?: InfoColorScheme) {
    return this.environment === null ? DEFAULT_COLORS : resolveColorScheme(this.environment.data.colorScheme, override);
  }

  private clearMap() {
    this.mapObjects.clear();
    this.cutParticles.setMap(null);
    this.data = null;
    this.replayView.setMapHasNotes(false);
    this.replayView.setNoodleTrailLocalSpace(false);
    this.environmentLights.clearMap();
    this.mirror.updateMaterials(this.scene);
  }

  private baseProvider(name: string, beat: number): readonly number[] | undefined {
    const data = this.data;
    const colors = this.colors;
    if (name === 'baseNote0Color') return rgba(data?.leftHanded === true ? colors.rightNote : colors.leftNote);
    if (name === 'baseNote1Color') return rgba(data?.leftHanded === true ? colors.leftNote : colors.rightNote);
    if (name === 'baseObstaclesColor') return rgba(colors.obstacle);
    if (name === 'baseSaberAColor') return rgba(colors.leftNote);
    if (name === 'baseSaberBColor') return rgba(colors.rightNote);
    if (name === 'baseEnvironmentColor0') return rgba(colors.environmentLeft);
    if (name === 'baseEnvironmentColor1') return rgba(colors.environmentRight);
    if (name === 'baseEnvironmentColorW') return rgba(colors.environmentWhite);
    if (name === 'baseEnvironmentColor0Boost') return rgba(colors.environmentLeftBoost);
    if (name === 'baseEnvironmentColor1Boost') return rgba(colors.environmentRightBoost);
    if (name === 'baseEnvironmentColorWBoost') return rgba(colors.environmentWhiteBoost);
    const seconds = songBpmTimeToSeconds(beat, data?.songBpm ?? 120);
    if (name === 'baseSongTime') return [seconds];
    if (name === 'baseSongLength') return [this.songDuration];
    if (name === 'basePlayerHeight') return [this.playerHeightAt(seconds)];
    if (data !== null) {
      const movement = data.movementStateAt?.(beat);
      if (name === 'baseNoteJumpMovementSpeed') return [movement?.noteJumpSpeed ?? data.noteJumpSpeed ?? 0];
      if (name === 'baseNoteJumpStartBeatOffset') return [data.noteStartBeatOffset ?? 0];
      if (name === 'baseJumpDistance') return [movement?.jumpDistance ?? 0];
    }
    return this.replayView.baseProvider(name, seconds);
  }

  private playerHeightAt(time: number) {
    const data = this.data;
    if (data === null) return 1.8;
    let low = 0;
    let high = data.replayHeights.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if ((data.replayHeights[middle]?.time ?? Number.POSITIVE_INFINITY) <= time) low = middle + 1;
      else high = middle;
    }
    return data.replayHeights[low - 1]?.height ?? data.initialPlayerHeight;
  }

  private update(now: number) {
    const data = this.data;
    if (this.environment !== null) {
      const fog = this.environmentLights.update(now, this.baseProviders);
      if (fog !== undefined) this.pipeline.setFogParams(fog);
    }
    if (data === null) return;
    if (isForcedLightshowMode(this.lightshowMode)) return;
    const replayTime = songBpmTimeToSeconds(now, data.songBpm);
    this.playerCameraRoot.position.set(0, 0, 0);
    this.playerCameraRoot.quaternion.identity();
    this.playerCameraRoot.scale.set(1, 1, 1);
    this.playerCameraHead.position.set(0, 0, 0);
    this.playerCameraHead.quaternion.identity();
    this.playerCameraHead.scale.set(1, 1, 1);
    const rootTrack = sampleNoodlePlayerTrack(data.noodle, 'Root', now, this.baseProviders, data.leftHanded);
    const headTrack = sampleNoodlePlayerTrack(data.noodle, 'Head', now, this.baseProviders, data.leftHanded);
    if (!this.replayView.hasReplay || this.replayView.cameraMode === 'static') {
      this.noodlePlayerTransform.apply(this.playerCameraRoot, rootTrack, data.leftHanded);
      this.noodlePlayerTransform.apply(this.playerCameraHead, headTrack, data.leftHanded);
    }
    this.replayView.update(
      replayTime,
      this.replayView.hasReplay
        ? {
            root: rootTrack,
            head: headTrack,
            leftHand: sampleNoodlePlayerTrack(data.noodle, 'LeftHand', now, this.baseProviders, data.leftHanded),
            rightHand: sampleNoodlePlayerTrack(data.noodle, 'RightHand', now, this.baseProviders, data.leftHanded),
          }
        : undefined,
      data.leftHanded,
    );
    this.mapObjects.update(now, this.replayView, this.baseProviders);
    this.cutParticles.update(replayTime, this.colors);
  }

  render(renderer: WebGLRenderer, beat = this.beatSource()) {
    const now = this.environment === null && this.data === null ? 0 : beat;
    this.update(now);
    this.mapObjects.noteReflection.render(renderer);
    this.scene.updateMatrixWorld();
    if (this.environment?.applyConstraints() === true) this.scene.updateMatrixWorld();
    this.replayView.hudRoot.batch(this.camera);
    this.instanceCamera = null;
    if (this.environment !== null) this.environmentLights.updateWorldLights(now);
    const mirrorRegion = visibleMirrorRegion(this.environmentMirrorConsumers, this.camera);
    if (mirrorRegion !== null) {
      this.mirror.render(renderer, this.scene, this.camera, mirrorRegion, (mirrorRenderer, mirrorCamera) => {
        this.pipeline.render(mirrorRenderer, mirrorCamera, this.environmentLights.lightSegments);
      });
    }
    this.pipeline.render(renderer, this.camera, this.environmentLights.lightSegments);
    const { grabsScreen } = this.replayView;
    const wallRegion = this.mapRoot.visible ? this.mapObjects.wallDisplacementRegion(this.camera) : null;
    const fog = (this.environment?.particles ?? []).filter(
      (particles) => particles.name === FOG_PARTICLES && visibleInHierarchy(particles),
    );
    this.postBloom.render(
      renderer,
      this.scene,
      this.camera,
      grabsScreen ? fullScreenRegion : wallRegion,
      grabsScreen,
      fog,
    );
    if (this.orthoViews.length > 0 && this.replayView.hasReplay && !isForcedLightshowMode(this.lightshowMode)) {
      this.renderOrthographicOverlays(renderer, now);
    }
    if (mirrorRegion !== null) renderer.getContext().flush();
  }

  private renderOrthographicOverlays(renderer: WebGLRenderer, beat: number) {
    const environmentRoot = this.environment?.root;
    const environmentVisible = environmentRoot?.visible ?? false;
    const skyboxVisible = this.skybox.visible;
    const mirrorVisible = this.mirror.mesh.visible;
    const hudVisible = this.replayView.hudRoot.visible;
    const fog = this.pipeline.fogUniforms;
    const fogAttenuation = fog._CustomFogAttenuation.value;
    const fogHeight = fog._CustomFogHeightFogHeight.value;
    const fogStartY = fog._CustomFogHeightFogStartY.value;

    try {
      if (environmentRoot !== undefined) environmentRoot.visible = false;
      this.skybox.visible = false;
      this.mirror.mesh.visible = false;
      this.replayView.hudRoot.visible = false;
      this.replayView.setOrthographicOverlayRendering(true);
      fog._CustomFogAttenuation.value = 0;
      fog._CustomFogHeightFogHeight.value = 1;
      fog._CustomFogHeightFogStartY.value = -1_000_000;
      if (this.screenDisplacementEffects) this.mapObjects.setScreenDisplacementEffects(false);
      const halfJumpDistance = this.data?.movementStateAt?.(beat).halfJumpDistance;
      this.orthoViews.forEach((view, index) => {
        const element = this.orthoOverlayElement(index);
        if (element === null) return;
        this.replayOrthographicOverlay.setView(view);
        this.replayOrthographicOverlay.setHalfJumpDistance(halfJumpDistance);
        this.replayOrthographicOverlay.render(renderer, this.scene, element);
      });
    } finally {
      if (this.screenDisplacementEffects) this.mapObjects.setScreenDisplacementEffects(true);
      fog._CustomFogAttenuation.value = fogAttenuation;
      fog._CustomFogHeightFogHeight.value = fogHeight;
      fog._CustomFogHeightFogStartY.value = fogStartY;
      this.replayView.setOrthographicOverlayRendering(false);
      this.replayView.hudRoot.visible = hudVisible;
      this.mirror.mesh.visible = mirrorVisible;
      this.skybox.visible = skyboxVisible;
      if (environmentRoot !== undefined) environmentRoot.visible = environmentVisible;
    }
  }

  setStaticReplayCameraFocus(zoom: number, focus: ReplayVector3 | null) {
    this.replayView.setStaticCameraFocus(zoom, focus === null ? null : new Vector3(focus.x, focus.y, -focus.z));
  }

  get textSyncing() {
    return hudTextSyncing();
  }

  projectReplayPoint({ x, y, z }: ReplayVector3) {
    const point = this.projectedPoint.set(x, y, -z).project(this.camera);
    if (Math.abs(point.z) > 1) return null;
    return { x: (point.x + 1) / 2, y: (1 - point.y) / 2 };
  }

  contextRestored() {
    this.pipeline.invalidate();
    this.mapObjects.noteReflection.invalidate();
  }

  setSize(width: number, height: number) {
    this.replayView.setCameraAspect(width / Math.max(height, 1));
  }

  dispose() {
    this.environmentRequest?.controller.abort();
    this.environmentRequest = null;
    if (this.environment !== null) {
      this.scene.remove(this.environment.root);
      this.environment.dispose();
    }
    this.mapObjects.dispose();
    this.cutParticles.dispose();
    this.replayView.dispose();
    this.replayOrthographicOverlay.dispose();
    this.skybox.material.dispose();
    this.mirror.mesh.material.dispose();
    this.skybox.geometry.dispose();
    this.mirror.dispose();
    this.pipeline.dispose();
    this.postBloom.dispose();
  }
}
