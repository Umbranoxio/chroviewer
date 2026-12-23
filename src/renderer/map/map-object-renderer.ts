import {
  Color,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  ShaderMaterial,
  TextureLoader,
  Vector3,
  Vector4,
  type BufferGeometry,
  type Camera,
  type Group,
  type Material,
  type Texture,
} from 'three';

import type { PointSampleContext } from '../../core/animation/point-definition';
import { secondsToSongBpmTime, songBpmTimeToSeconds } from '../../core/beatmap/bpm';
import { BOMB_COLOR, type ColorScheme, type Rgb } from '../../core/colors';
import type { NoodleBeatmapData, NoodleObjectData } from '../../core/noodle-data';
import { noodleTrackControlsTime, sampleNoodlePlayerTrack, type NoodleTransform } from '../../core/noodle-runtime';
import { LANE_SIZE, NOTE_Y_OFFSET, Y_OFFSET, Z_OFFSET } from '../../core/placement/grid';
import {
  aheadDistance,
  currentHalfJumpDurationInBeats,
  currentSpawnBeat,
  currentUnitsPerBeat,
  isVisibleBeforeHit,
  noteJumpAheadDistance,
  spawnFlipProgress,
  spawnFlipYOffset,
  spawnProgress,
  spawnRotationProgress,
  wallAheadDistance,
  wallSpawnScale,
} from '../../core/placement/jump-path';
import type {
  ArcInstance,
  BombInstance,
  ChainLinkInstance,
  MapRenderData,
  NoteInstance,
  WallInstance,
} from '../../core/placement/map-render-data';
import type { ReplayPose } from '../../core/replay/types';
import type { SpawnState } from '../../core/spawn/variable-njs';
import type { WallVisibility } from '../../core/viewer-settings';
import type { FogUniforms } from '../bloomfog/pipeline';
import {
  createArcMaterial,
  createArrowGlowMaterial,
  createBombMaterial,
  createCircleGlowMaterial,
  createDecorativeArrowGlowMaterial,
  createDecorativeDirectionalMaterial,
  createDirectionalMaterial,
  createHitLineMaterial,
  createLegacySolidObstacleMaterial,
  createNoteMaterial,
  createObstacleDisplacementMaterial,
  createObstacleFakeGlowMaterial,
  createObstacleMaterial,
  createObstacleOutlineMaterial,
} from '../materials/map-object-materials';
import { linearColor, shaderColorUniform, shaderNumberUniform, shaderUniformValue } from '../materials/shared';
import { AFTER_SCREEN_DISPLACEMENT_LAYER, SCREEN_DISPLACEMENT_LAYER } from '../mirror/planar-mirror';
import { NoteLookRotation } from '../note-look-rotation';
import { NoteReflection } from '../note-reflection';
import {
  arcCrossedStripGeometry,
  arrowGeometry,
  arrowGlowGeometry,
  bombGeometry,
  chainLinkGeometry,
  circleGlowGeometry,
  noteBodyGeometry,
  wallCoreGeometry,
  wallFrameGeometry,
} from '../object-geometry';
import type { NoteReflectionQuality } from '../quality';
import type { ReplayView } from '../replay/replay-view';
import { wallTransform } from '../wall-transform';
import { ActiveWindowIndex } from './active-window-index';
import { InstancedGroup } from './instanced-group';
import {
  animatedNoodleColor,
  noodleMovementBeat,
  noodleObjectVisible,
  sampleNoodleRenderObject,
} from './noodle-object-runtime';
import { NoodleObjectTransform } from './noodle-object-transform';
import { NoteHitboxes } from './note-hitboxes';

interface ArcEntry {
  mesh: Mesh<BufferGeometry, ShaderMaterial>;
  arc: ArcInstance;
}

interface NoteLookState {
  rotation: Quaternion;
  nextPreviewBeat: number;
  lastSampleTime: number;
  finished: boolean;
  usesReplayPoses: boolean;
}

interface WallCoreEntry {
  matrix: Matrix4;
  color: readonly [number, number, number, number?];
  dissolve: number;
  cutoutSeed: number;
  uvScale: Rgb;
  distance: number;
}

const zAxis = new Vector3(0, 0, 1);
const yAxis = new Vector3(0, 1, 0);
const mapPlayerCenter = new Vector3(0, 1.7, 0);
const degToRad = Math.PI / 180;
const previewRotationFps = 90;
const laneHalfWidth = LANE_SIZE * 2;
const laneHeight = LANE_SIZE * 5;
const laneTolerance = 0.01;
const white: Rgb = [1, 1, 1];
const unitScale: Rgb = [1, 1, 1];

function createWindowIndex(
  items: readonly { enterBeat: number; despawnBeat: number; noodle?: NoodleObjectData }[],
  noodle: NoodleBeatmapData,
) {
  return new ActiveWindowIndex(
    items.length,
    (index) => items[index]?.enterBeat ?? Infinity,
    (index) => {
      const item = items[index];
      return noodleTrackControlsTime(item?.noodle, noodle) ? Infinity : (item?.despawnBeat ?? -Infinity);
    },
    true,
  );
}

export class MapObjectRenderer {
  private readonly hitLine = new Mesh(new PlaneGeometry(2.5, 0.025), createHitLineMaterial());
  private readonly hitboxes = new NoteHitboxes();
  readonly noteReflection: NoteReflection;
  private readonly sliderMistNoise = new TextureLoader().load(
    `${import.meta.env.BASE_URL}textures/slider-mist-noise.png`,
  );
  private readonly obstacleDisplacementNoise = new TextureLoader().load(
    `${import.meta.env.BASE_URL}textures/obstacle-displacement-noise.png`,
  );
  private readonly matrix = new Matrix4();
  private readonly wallRootMatrix = new Matrix4();
  private readonly wallGeometryMatrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly wallOffset = new Vector3();
  private readonly spawnPosition = new Vector3();
  private readonly poseHeadPosition = new Vector3();
  private readonly cameraPosition = new Vector3();
  private readonly wallWorldPosition = new Vector3();
  private readonly quaternion = new Quaternion();
  private readonly noteLookRotation = new NoteLookRotation();
  private readonly scale = new Vector3();
  private readonly noteScale = new Vector3(1, 1, 1);
  private readonly pose = {
    matrix: this.matrix,
    position: this.position,
    quaternion: this.quaternion,
    scale: this.scale,
  };
  private readonly noodleObjectTransform = new NoodleObjectTransform();
  private readonly arcColor = new Color();
  private readonly wallEdgeScale: [number, number, number] = [1, 1, 1];
  private readonly displacementViewProjection = new Matrix4();
  private readonly displacementClip = new Matrix4();
  private readonly displacementCorner = new Vector4();
  private readonly displacementRegion = { minX: 0, minY: 0, maxX: 1, maxY: 1 };
  private readonly noteLookStates = new Map<NoteInstance, NoteLookState>();

  private data: MapRenderData | null = null;
  private colors: ColorScheme | null = null;
  private noteBodies: InstancedGroup[] = [];
  private arrows: InstancedGroup[] = [];
  private decorativeArrows: InstancedGroup[] = [];
  private arrowGlows: InstancedGroup[] = [];
  private decorativeArrowGlows: InstancedGroup[] = [];
  private circleGlows: InstancedGroup[] = [];
  private bombs: InstancedGroup | null = null;
  private links: InstancedGroup[] = [];
  private wallCores: InstancedGroup | null = null;
  private legacySolidWallCores: InstancedGroup | null = null;
  private wallFrames: InstancedGroup | null = null;
  private wallFakeGlows: InstancedGroup | null = null;
  private wallCoreLowMaterial: Material | null = null;
  private wallCoreHighMaterial: ShaderMaterial | null = null;
  private wallCoreEntries: WallCoreEntry[] = [];
  private screenDisplacementEffects = true;
  private previewHitNotes = true;
  private previewHitLine = false;
  private previewNotesLookAtPlayer = false;
  private showHitboxes = false;
  private wallVisibility: WallVisibility = 'all';
  private instanceGroups: InstancedGroup[] = [];
  private arcEntries: ArcEntry[] = [];
  private noteReplayWindows: ActiveWindowIndex | null = null;
  private bombWindows: ActiveWindowIndex | null = null;
  private linkReplayWindows: ActiveWindowIndex | null = null;
  private wallWindows: ActiveWindowIndex | null = null;
  private arcWindows: ActiveWindowIndex | null = null;
  private objectBeat = Number.NaN;
  private ownedMaterials: Material[] = [];
  private noteColorMaterials: ShaderMaterial[] = [];
  private obstacleColorMaterials: ShaderMaterial[] = [];

  constructor(
    private readonly root: Group,
    private readonly fog: FogUniforms,
    private readonly screenDisplacementTexture: { value: Texture },
    private readonly camera: Camera,
    noteReflectionQuality: NoteReflectionQuality,
  ) {
    this.noteReflection = new NoteReflection(noteReflectionQuality);
    this.sliderMistNoise.wrapS = RepeatWrapping;
    this.sliderMistNoise.wrapT = RepeatWrapping;
    this.obstacleDisplacementNoise.wrapS = RepeatWrapping;
    this.obstacleDisplacementNoise.wrapT = RepeatWrapping;
    this.hitLine.name = 'preview-hit-line';
    this.hitLine.geometry.rotateX(-Math.PI / 2);
    this.hitLine.position.set(0, 0.01, -Z_OFFSET);
    this.hitLine.visible = false;
    this.root.add(this.hitLine, this.hitboxes.root);
  }

  setMap(data: MapRenderData, colors: ColorScheme) {
    this.data = data;
    this.colors = colors;
    const arcColors: Rgb[] = [colors.leftNote, colors.rightNote];
    const noteMaterials = [
      createNoteMaterial(this.fog, colors.leftNote, this.noteReflection.texture),
      createNoteMaterial(this.fog, colors.rightNote, this.noteReflection.texture),
    ];
    const directionalMaterials = [createDirectionalMaterial(this.fog), createDirectionalMaterial(this.fog)];
    const usesDecorativeArrows = data.notes.some((note) => note.noodle !== undefined && !note.interactable);
    const decorativeDirectionalMaterials = usesDecorativeArrows
      ? [createDecorativeDirectionalMaterial(this.fog), createDecorativeDirectionalMaterial(this.fog)]
      : [];
    const arrowGlowMaterials = [createArrowGlowMaterial(this.fog), createArrowGlowMaterial(this.fog)];
    const decorativeArrowGlowMaterials = usesDecorativeArrows
      ? [createDecorativeArrowGlowMaterial(this.fog), createDecorativeArrowGlowMaterial(this.fog)]
      : [];
    const circleGlowMaterials = [createCircleGlowMaterial(this.fog), createCircleGlowMaterial(this.fog)];
    const bombMaterial = createBombMaterial(this.fog, this.noteReflection.texture);
    const wallCoreLowMaterial = createObstacleMaterial(this.fog, colors.obstacle);
    const wallCoreHighMaterial = createObstacleDisplacementMaterial(
      this.fog,
      colors.obstacle,
      this.screenDisplacementTexture,
      this.obstacleDisplacementNoise,
    );
    const legacySolidWallCoreMaterial = data.walls.some((wall) => wall.legacySolidCore === true)
      ? createLegacySolidObstacleMaterial(colors.obstacle)
      : null;
    this.wallCoreLowMaterial = wallCoreLowMaterial;
    this.wallCoreHighMaterial = wallCoreHighMaterial;
    const wallFrameMaterial = createObstacleOutlineMaterial(this.fog, colors.obstacle);
    const wallFakeGlowMaterial = createObstacleFakeGlowMaterial(this.fog, colors.obstacle);
    this.noteColorMaterials = noteMaterials;
    this.obstacleColorMaterials = [
      wallCoreLowMaterial,
      wallCoreHighMaterial,
      ...(legacySolidWallCoreMaterial === null ? [] : [legacySolidWallCoreMaterial]),
      wallFrameMaterial,
      wallFakeGlowMaterial,
    ];
    this.ownedMaterials = [
      ...noteMaterials,
      ...directionalMaterials,
      ...decorativeDirectionalMaterials,
      ...arrowGlowMaterials,
      ...decorativeArrowGlowMaterials,
      ...circleGlowMaterials,
      bombMaterial,
      wallCoreLowMaterial,
      wallCoreHighMaterial,
      ...(legacySolidWallCoreMaterial === null ? [] : [legacySolidWallCoreMaterial]),
      wallFrameMaterial,
      wallFakeGlowMaterial,
    ];

    this.noteBodies = noteMaterials.map(
      (material) => new InstancedGroup(noteBodyGeometry(), material, data.capacity.notes),
    );
    this.arrows = directionalMaterials.map(
      (material) => new InstancedGroup(arrowGeometry(), material, data.capacity.notes),
    );
    this.decorativeArrows = decorativeDirectionalMaterials.map(
      (material) => new InstancedGroup(arrowGeometry(), material, data.capacity.notes),
    );
    this.arrowGlows = arrowGlowMaterials.map(
      (material) => new InstancedGroup(arrowGlowGeometry(), material, data.capacity.notes),
    );
    this.decorativeArrowGlows = decorativeArrowGlowMaterials.map(
      (material) => new InstancedGroup(arrowGlowGeometry(), material, data.capacity.notes),
    );
    this.circleGlows = circleGlowMaterials.map(
      (material) => new InstancedGroup(circleGlowGeometry(), material, data.capacity.notes),
    );
    this.bombs = new InstancedGroup(bombGeometry(), bombMaterial, data.capacity.bombs);
    this.links = noteMaterials.map(
      (material) => new InstancedGroup(chainLinkGeometry(), material, data.capacity.chainLinks),
    );
    this.wallCores = new InstancedGroup(wallCoreGeometry(), wallCoreLowMaterial, data.capacity.walls);
    this.legacySolidWallCores =
      legacySolidWallCoreMaterial === null
        ? null
        : new InstancedGroup(wallCoreGeometry(), legacySolidWallCoreMaterial, data.capacity.walls);
    this.wallFrames = new InstancedGroup(wallFrameGeometry(), wallFrameMaterial, data.capacity.walls, true);
    this.wallFakeGlows = new InstancedGroup(wallFrameGeometry(), wallFakeGlowMaterial, data.capacity.walls, true);
    this.wallCores.mesh.userData.mirrorExcluded = true;
    if (this.legacySolidWallCores !== null) this.legacySolidWallCores.mesh.userData.mirrorExcluded = true;
    this.wallFakeGlows.mesh.userData.mirrorExcluded = true;
    for (const group of [...this.arrowGlows, ...this.decorativeArrowGlows]) {
      group.mesh.layers.set(AFTER_SCREEN_DISPLACEMENT_LAYER);
    }
    this.wallFakeGlows.mesh.layers.set(AFTER_SCREEN_DISPLACEMENT_LAYER);
    this.instanceGroups = [
      ...this.noteBodies,
      ...this.arrows,
      ...this.decorativeArrows,
      ...this.arrowGlows,
      ...this.decorativeArrowGlows,
      ...this.circleGlows,
      this.bombs,
      ...this.links,
      this.wallCores,
      ...(this.legacySolidWallCores === null ? [] : [this.legacySolidWallCores]),
      this.wallFrames,
      this.wallFakeGlows,
    ];
    for (const group of this.instanceGroups) this.root.add(group.mesh);
    this.hitboxes.setCapacity(data.capacity.notes + data.capacity.chainLinks, data.capacity.bombs);
    this.setScreenDisplacementEffects(this.screenDisplacementEffects);

    this.arcEntries = data.arcs.map((arc) => {
      const color = arcColors[arc.colorIndex] ?? colors.leftNote;
      const material = createArcMaterial(this.fog, arc.customColor ?? color, this.sliderMistNoise, {
        ...arc,
        disableGravity: arc.noodle?.disableGravity,
      });
      this.ownedMaterials.push(material);
      const mesh = new Mesh(arcCrossedStripGeometry(arc.points), material);
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.root.add(mesh);
      return { mesh, arc };
    });
    this.noteReplayWindows = createWindowIndex(data.notes, data.noodle);
    this.bombWindows = createWindowIndex(data.bombs, data.noodle);
    this.linkReplayWindows = createWindowIndex(data.chainLinks, data.noodle);
    this.wallWindows = createWindowIndex(data.walls, data.noodle);
    this.arcWindows = createWindowIndex(data.arcs, data.noodle);
  }

  setColors(colors: ColorScheme) {
    this.colors = colors;
    [colors.leftNote, colors.rightNote].forEach((color, index) => {
      const material = this.noteColorMaterials[index];
      if (material !== undefined)
        shaderColorUniform(material, '_Color')
          ?.setRGB(...color)
          .convertSRGBToLinear();
    });
    for (const material of this.obstacleColorMaterials) {
      shaderColorUniform(material, '_Color')
        ?.setRGB(...colors.obstacle)
        .convertSRGBToLinear();
    }
    const arcColors = [linearColor(colors.leftNote), linearColor(colors.rightNote)];
    for (const { arc, mesh } of this.arcEntries) {
      if (arc.customColor !== undefined) continue;
      const color = arcColors[arc.colorIndex] ?? arcColors[0];
      if (color === undefined) continue;
      shaderUniformValue(mesh.material, '_ArcColor')?.set(color.r, color.g, color.b, 1);
    }
    this.invalidate();
  }

  setScreenDisplacementEffects(enabled: boolean) {
    this.screenDisplacementEffects = enabled;
    if (this.wallCores === null) return;
    const material = enabled ? this.wallCoreHighMaterial : this.wallCoreLowMaterial;
    if (material !== null) this.wallCores.mesh.material = material;
    this.wallCores.mesh.layers.set(enabled ? SCREEN_DISPLACEMENT_LAYER : 0);
  }

  setPreviewNotesLookAtPlayer(enabled: boolean) {
    if (enabled === this.previewNotesLookAtPlayer) return;
    this.previewNotesLookAtPlayer = enabled;
    this.invalidate();
  }

  setPreviewHitNotes(enabled: boolean) {
    if (enabled === this.previewHitNotes) return;
    this.previewHitNotes = enabled;
    this.invalidate();
  }

  setShowHitboxes(enabled: boolean) {
    if (enabled === this.showHitboxes) return;
    this.showHitboxes = enabled;
    this.hitboxes.root.visible = enabled;
    this.invalidate();
  }

  setNoteScale(scale: number) {
    if (scale === this.noteScale.x) return;
    this.noteScale.setScalar(scale);
    this.invalidate();
  }

  setWallVisibility(visibility: WallVisibility) {
    if (visibility === this.wallVisibility) return;
    this.wallVisibility = visibility;
    this.invalidate();
  }

  setPreviewHitLine(enabled: boolean) {
    if (enabled === this.previewHitLine) return;
    this.previewHitLine = enabled;
    this.invalidate();
  }

  invalidate() {
    this.objectBeat = Number.NaN;
    this.noteLookStates.clear();
  }

  wallDisplacementRegion(camera: Camera) {
    const walls = this.wallCores;
    const material = this.wallCoreHighMaterial;
    if (walls === null || material === null || walls.mesh.material !== material || walls.mesh.count === 0) return null;
    const region = this.displacementRegion;
    region.minX = region.minY = Number.POSITIVE_INFINITY;
    region.maxX = region.maxY = Number.NEGATIVE_INFINITY;
    const strength = shaderNumberUniform(material, '_WallDisplacementStrength') ?? 0;
    const tintToWhite = shaderNumberUniform(material, '_WallTintToWhite') ?? 0;
    const alphas = walls.mesh.geometry.getAttribute('instanceColorAlpha');
    const geometry = walls.mesh.geometry;
    if (geometry.boundingBox === null) geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    if (bounds === null) return null;
    const viewProjection = this.displacementViewProjection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    const corner = this.displacementCorner;
    for (let index = 0; index < walls.mesh.count; index++) {
      const clip = walls.mesh.getMatrixAt(index, this.displacementClip);
      clip.premultiply(walls.mesh.matrixWorld).premultiply(viewProjection);
      let minW = Number.POSITIVE_INFINITY;
      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (let cornerIndex = 0; cornerIndex < 8; cornerIndex++) {
        corner
          .set(
            cornerIndex & 1 ? bounds.max.x : bounds.min.x,
            cornerIndex & 2 ? bounds.max.y : bounds.min.y,
            cornerIndex & 4 ? bounds.max.z : bounds.min.z,
            1,
          )
          .applyMatrix4(clip);
        if (!(corner.w > 0)) return this.fullDisplacementRegion();
        minW = Math.min(minW, corner.w);
        minX = Math.min(minX, corner.x / corner.w);
        minY = Math.min(minY, corner.y / corner.w);
        maxX = Math.max(maxX, corner.x / corner.w);
        maxY = Math.max(maxY, corner.y / corner.w);
      }
      const alpha = alphas.getX(index);
      const reach = (0.5 * strength * Math.abs(alpha + (1 - alpha) * tintToWhite)) / minW;
      region.minX = Math.min(region.minX, minX * 0.5 + 0.5 - reach);
      region.minY = Math.min(region.minY, minY * 0.5 + 0.5 - reach);
      region.maxX = Math.max(region.maxX, maxX * 0.5 + 0.5 + reach);
      region.maxY = Math.max(region.maxY, maxY * 0.5 + 0.5 + reach);
    }
    return region;
  }

  private fullDisplacementRegion() {
    const region = this.displacementRegion;
    region.minX = region.minY = 0;
    region.maxX = region.maxY = 1;
    return region;
  }

  update(now: number, replayView: ReplayView, context?: PointSampleContext) {
    const data = this.data;
    const colors = this.colors;
    if (data === null || colors === null) return;
    this.root.position.z = data.tracksPlayerZ && replayView.hasPoses ? replayView.trackedHeadZ : 0;
    if (now === this.objectBeat) return;
    this.objectBeat = now;
    this.root.updateWorldMatrix(true, false);
    this.camera.getWorldPosition(this.cameraPosition);
    const replayTime = songBpmTimeToSeconds(now, data.songBpm);
    const movementState = data.movementStateAt(now);
    for (const group of this.instanceGroups) group.begin();
    this.hitboxes.begin();
    const replayLoaded = replayView.hasReplay;
    const hitPreviewNotes = !replayLoaded && this.previewHitNotes;
    this.hitLine.visible = !replayLoaded && this.previewHitLine;

    this.updateNotes(now, replayTime, data, colors, movementState, replayView, replayLoaded, hitPreviewNotes, context);
    this.updateBombs(now, replayTime, data, movementState, context);
    this.updateChainLinks(now, replayTime, data, colors, movementState, hitPreviewNotes, context);
    this.updateWalls(now, data, colors, movementState, context);
    this.updateArcs(now, data, colors, movementState, context);

    for (const group of this.instanceGroups) group.end();
    this.hitboxes.end();
  }

  private updateNotes(
    now: number,
    replayTime: number,
    data: MapRenderData,
    colors: ColorScheme,
    movementState: SpawnState,
    replayView: ReplayView,
    replayLoaded: boolean,
    hitPreviewNotes: boolean,
    context?: PointSampleContext,
  ) {
    const activeNotes = this.noteReplayWindows?.at(now) ?? [];
    for (let colorIndex = 0; colorIndex < 2; colorIndex++) {
      for (const index of activeNotes) {
        const note = data.notes[index];
        if (note?.colorIndex !== colorIndex) continue;
        const duration = currentHalfJumpDurationInBeats(note, movementState) * 2;
        const noodle = sampleNoodleRenderObject(note, data.noodle, now, duration, context, data.leftHanded);
        const movementBeat = noodleMovementBeat(note, now, noodle, duration);
        const jump = spawnProgress(note, movementBeat, movementState);
        const x = note.startX + (note.x - note.startX) * spawnFlipProgress(note, movementBeat, movementState);
        const y = note.noodle?.disableGravity
          ? note.y
          : note.startY +
            (note.y - note.startY) * jump +
            spawnFlipYOffset(note, movementBeat, note.flipYSide, movementState);
        const rotation =
          note.rotationDeg *
          (note.noodle?.disableLook === true ? 1 : spawnRotationProgress(note, movementBeat, movementState));
        const interactable = noodle.interactable === undefined ? note.interactable : noodle.interactable >= 1;
        const visible =
          noodleObjectVisible(note, now, movementBeat, noodle) &&
          (!hitPreviewNotes || !interactable || isVisibleBeforeHit(note, movementBeat));
        if (!visible || (note.replayEndTime !== undefined && replayTime >= note.replayEndTime)) continue;
        const bodyDissolve = noodle.dissolve ?? 1;
        const arrowDissolve = noodle.dissolveArrow ?? 1;
        const noteTime = songBpmTimeToSeconds(note.beat, data.songBpm);
        if (note.lookAtPlayer && !note.noodle?.disableLook && (replayLoaded || this.previewNotesLookAtPlayer)) {
          this.composeLookNoteAt(
            note,
            movementBeat,
            x,
            y,
            noteTime,
            replayTime,
            data,
            movementState,
            replayView.poseFrames,
            replayView.headPosition,
            replayView,
            noodle.time !== undefined,
            noodle,
            context,
          );
        } else {
          this.composeAt(note, movementBeat, x, y, rotation, true, movementState);
          const spawnBeat = currentSpawnBeat(note, movementState);
          const preJumpPosition =
            now < spawnBeat && noodle.definitePosition !== undefined
              ? this.spawnPosition.set(note.startX, note.startY, -aheadDistance(note, spawnBeat, movementState))
              : undefined;
          this.noodleObjectTransform.apply(
            this.pose,
            note.noodle,
            noodle,
            note.x,
            note.y,
            data.leftHanded,
            note.worldRotation,
            preJumpPosition,
            true,
          );
        }
        const color = animatedNoodleColor(
          noodle.color,
          note.customColor ?? (note.colorIndex === 1 ? colors.rightNote : colors.leftNote),
        );
        if (this.showHitboxes && interactable) this.hitboxes.pushNote(this.matrix, note.dot);
        this.matrix.scale(this.noteScale);
        if (bodyDissolve > 0) this.noteBodies[colorIndex]?.push(this.matrix, color, bodyDissolve, index + 1);
        const faceVisible =
          noodle.dissolveArrow !== undefined || movementBeat < currentSpawnBeat(note, movementState) + duration * 0.75;
        if (arrowDissolve > 0 && faceVisible) {
          if (note.dot) {
            this.circleGlows[colorIndex]?.push(this.matrix, color, arrowDissolve, -index - 1);
          } else {
            const decorative = !interactable && noodle.dissolveArrow !== undefined && arrowDissolve > bodyDissolve;
            const arrows = decorative ? this.decorativeArrows : this.arrows;
            const arrowGlows = decorative ? this.decorativeArrowGlows : this.arrowGlows;
            arrows[colorIndex]?.push(this.matrix, white, arrowDissolve, -index - 1);
            arrowGlows[colorIndex]?.push(this.matrix, color, arrowDissolve, -index - 1);
          }
        }
      }
    }
  }

  private updateBombs(
    now: number,
    replayTime: number,
    data: MapRenderData,
    movementState: SpawnState,
    context?: PointSampleContext,
  ) {
    for (const index of this.bombWindows?.at(now) ?? []) {
      const bomb = data.bombs[index];
      if (bomb === undefined) continue;
      const duration = currentHalfJumpDurationInBeats(bomb, movementState) * 2;
      const noodle = sampleNoodleRenderObject(bomb, data.noodle, now, duration, context, data.leftHanded);
      const movementBeat = noodleMovementBeat(bomb, now, noodle, duration);
      if (
        !noodleObjectVisible(bomb, now, movementBeat, noodle) ||
        (bomb.replayEndTime !== undefined && replayTime >= bomb.replayEndTime)
      ) {
        continue;
      }
      const y = bomb.noodle?.disableGravity
        ? bomb.y
        : bomb.startY + (bomb.y - bomb.startY) * spawnProgress(bomb, movementBeat, movementState);
      if ((noodle.dissolve ?? 1) <= 0) continue;
      this.composeAt(bomb, movementBeat, bomb.x, y, 0, true, movementState);
      const spawnBeat = currentSpawnBeat(bomb, movementState);
      const preJumpPosition =
        now < spawnBeat && noodle.definitePosition !== undefined
          ? this.spawnPosition.set(bomb.x, bomb.startY, -aheadDistance(bomb, spawnBeat, movementState))
          : undefined;
      this.noodleObjectTransform.apply(
        this.pose,
        bomb.noodle,
        noodle,
        bomb.x,
        bomb.y,
        data.leftHanded,
        bomb.worldRotation,
        preJumpPosition,
      );
      if (this.showHitboxes && (noodle.interactable === undefined || noodle.interactable >= 1)) {
        this.hitboxes.pushBomb(this.matrix);
      }
      this.bombs?.push(
        this.matrix,
        animatedNoodleColor(noodle.color, bomb.customColor ?? BOMB_COLOR),
        noodle.dissolve ?? 1,
        index + 1,
      );
    }
  }

  private updateChainLinks(
    now: number,
    replayTime: number,
    data: MapRenderData,
    colors: ColorScheme,
    movementState: SpawnState,
    hitPreviewNotes: boolean,
    context?: PointSampleContext,
  ) {
    const activeLinks = this.linkReplayWindows?.at(now) ?? [];
    for (let colorIndex = 0; colorIndex < 2; colorIndex++) {
      for (const index of activeLinks) {
        const link = data.chainLinks[index];
        if (link?.colorIndex !== colorIndex) continue;
        const duration = currentHalfJumpDurationInBeats(link, movementState) * 2;
        const noodle = sampleNoodleRenderObject(link, data.noodle, now, duration, context, data.leftHanded);
        const movementBeat = noodleMovementBeat(link, now, noodle, duration);
        const jump = spawnProgress(link, movementBeat, movementState);
        const y = link.noodle?.disableGravity ? link.y : Y_OFFSET + (link.y - Y_OFFSET) * jump;
        const rotation = link.rotationDeg * spawnRotationProgress(link, movementBeat, movementState);
        const interactable = noodle.interactable === undefined ? link.interactable : noodle.interactable >= 1;
        const visible =
          noodleObjectVisible(link, now, movementBeat, noodle) &&
          (!hitPreviewNotes || !interactable || isVisibleBeforeHit(link, movementBeat));
        if (!visible || (link.replayEndTime !== undefined && replayTime >= link.replayEndTime)) continue;
        if ((noodle.dissolve ?? 1) <= 0) continue;
        this.composeAt(link, movementBeat, link.x, y, rotation, false, movementState);
        const spawnBeat = currentSpawnBeat(link, movementState);
        const preJumpPosition =
          now < spawnBeat && noodle.definitePosition !== undefined
            ? this.spawnPosition.set(link.x, Y_OFFSET, -aheadDistance(link, spawnBeat, movementState))
            : undefined;
        this.noodleObjectTransform.apply(
          this.pose,
          link.noodle,
          noodle,
          link.x,
          link.y,
          data.leftHanded,
          link.worldRotation,
          preJumpPosition,
          true,
        );
        const color = animatedNoodleColor(
          noodle.color,
          link.customColor ?? (link.colorIndex === 1 ? colors.rightNote : colors.leftNote),
        );
        if (this.showHitboxes && interactable) {
          this.hitboxes.pushChainLink(
            this.matrix,
            currentUnitsPerBeat(link, movementState) * link.timeToPrevColorNoteBeats,
          );
        }
        this.matrix.scale(this.noteScale);
        this.links[colorIndex]?.push(this.matrix, color, noodle.dissolve ?? 1, index + 1);
      }
    }
  }

  private updateWalls(
    now: number,
    data: MapRenderData,
    colors: ColorScheme,
    movementState: SpawnState,
    context?: PointSampleContext,
  ) {
    if (this.wallVisibility === 'none') return;
    let wallCoreCount = 0;
    for (const index of this.wallWindows?.at(now) ?? []) {
      const wall = data.walls[index];
      if (wall === undefined) continue;
      const duration =
        currentHalfJumpDurationInBeats(wall, movementState) * 2 + (wall.durationBeats ?? wall.pullBeat - wall.beat);
      const noodle = sampleNoodleRenderObject(wall, data.noodle, now, duration, context, data.leftHanded);
      const movementBeat = noodleMovementBeat(wall, now, noodle, duration);
      if (!noodleObjectVisible(wall, now, movementBeat, noodle)) continue;
      const reveal =
        wall.durationBeats !== undefined && wall.durationBeats < 0
          ? 1
          : wallSpawnScale(wall, movementBeat, movementState);
      if (reveal === 0) continue;
      if ((noodle.dissolve ?? 1) <= 0) continue;
      const wallLength =
        wall.durationBeats !== undefined && wall.usesGlobalNjs
          ? wall.durationBeats * currentUnitsPerBeat(wall, movementState)
          : wall.lengthUnits;
      const transform = wallTransform(
        wall,
        wallAheadDistance(wall, wall.pullBeat, movementBeat, movementState),
        reveal,
        wallLength,
      );
      this.setWallRootPosition(wall, transform.position, reveal, wallLength, this.position);
      this.quaternion.setFromAxisAngle(yAxis, transform.yawDeg * degToRad);
      this.noodleObjectTransform.applyWorldRotation(this.pose, wall.worldRotation);
      this.scale.set(1, 1, 1);
      const preJumpPosition =
        now < currentSpawnBeat(wall, movementState) && noodle.definitePosition !== undefined
          ? this.setWallRootPosition(
              wall,
              wallTransform(
                wall,
                wallAheadDistance(wall, wall.pullBeat, currentSpawnBeat(wall, movementState), movementState),
                1,
                wallLength,
              ).position,
              1,
              wallLength,
              this.spawnPosition,
            )
          : undefined;
      this.noodleObjectTransform.apply(
        this.pose,
        wall.noodle,
        noodle,
        wall.x,
        wall.y,
        data.leftHanded,
        wall.worldRotation,
        preJumpPosition,
      );
      let obstacleEdgeScale: Rgb | undefined;
      if (wall.legacyPrefabScaling === true) {
        this.wallEdgeScale[0] = Math.abs(this.scale.x);
        this.wallEdgeScale[1] = Math.abs(this.scale.y);
        this.wallEdgeScale[2] = Math.abs(this.scale.z);
        obstacleEdgeScale = this.wallEdgeScale;
      }
      this.wallRootMatrix.copy(this.matrix);
      this.wallOffset.set(0, (wall.height * reveal) / 2, -Math.abs(wallLength) / 2);
      this.quaternion.identity();
      this.scale.fromArray(transform.outlineScale);
      this.wallGeometryMatrix.compose(this.wallOffset, this.quaternion, this.scale);
      this.matrix.copy(this.wallRootMatrix).multiply(this.wallGeometryMatrix);
      if (this.wallVisibility === 'lanes' && !wallReachesLanes(wall, this.matrix)) continue;
      const color = noodle.color ?? wall.customColor ?? colors.obstacle;
      if (wall.legacySolidCore === true && noodle.color === undefined) {
        this.legacySolidWallCores?.push(this.matrix, color, noodle.dissolve ?? 1, index + 1);
        continue;
      }
      this.wallFrames?.push(this.matrix, color, noodle.dissolve ?? 1, index + 1, unitScale, obstacleEdgeScale);
      this.scale.set(
        transform.outlineScale[0] + 0.01,
        transform.outlineScale[1] + 0.01,
        transform.outlineScale[2] + 0.01,
      );
      this.wallGeometryMatrix.compose(this.wallOffset, this.quaternion, this.scale);
      this.matrix.copy(this.wallRootMatrix).multiply(this.wallGeometryMatrix);
      this.wallFakeGlows?.push(this.matrix, color, noodle.dissolve ?? 1, index + 1, unitScale, obstacleEdgeScale);
      this.scale.fromArray(transform.coreScale);
      this.wallGeometryMatrix.compose(this.wallOffset, this.quaternion, this.scale);
      this.matrix.copy(this.wallRootMatrix).multiply(this.wallGeometryMatrix);
      let core = this.wallCoreEntries[wallCoreCount];
      if (core === undefined) {
        core = {
          matrix: new Matrix4(),
          color,
          dissolve: 1,
          cutoutSeed: 1,
          uvScale: transform.coreScale,
          distance: 0,
        };
        this.wallCoreEntries.push(core);
      }
      core.matrix.copy(this.matrix);
      core.color = color;
      core.dissolve = noodle.dissolve ?? 1;
      core.cutoutSeed = index + 1;
      core.uvScale = transform.coreScale;
      this.wallWorldPosition.setFromMatrixPosition(this.matrix).applyMatrix4(this.root.matrixWorld);
      core.distance = this.wallWorldPosition.distanceToSquared(this.cameraPosition);
      wallCoreCount++;
    }
    this.wallCoreEntries.length = wallCoreCount;
    this.wallCoreEntries.sort((left, right) => right.distance - left.distance);
    for (const core of this.wallCoreEntries) {
      this.wallCores?.push(core.matrix, core.color, core.dissolve, core.cutoutSeed, core.uvScale);
    }
  }

  private updateArcs(
    now: number,
    data: MapRenderData,
    colors: ColorScheme,
    movementState: SpawnState,
    context?: PointSampleContext,
  ) {
    for (const index of this.arcWindows?.current ?? []) {
      const entry = this.arcEntries[index];
      if (entry !== undefined) entry.mesh.visible = false;
    }
    for (const index of this.arcWindows?.at(now) ?? []) {
      const entry = this.arcEntries[index];
      if (entry === undefined) continue;
      const arc = entry.arc;
      const hjdBeats = arc.usesGlobalNjs ? movementState.halfJumpDurationInBeats : arc.hjdBeats;
      const unitsPerBeat = arc.usesGlobalNjs
        ? movementState.halfJumpDistance / movementState.halfJumpDurationInBeats
        : arc.unitsPerBeat;
      const duration = hjdBeats * 1.5 + arc.tailBeat - arc.headBeat;
      const noodle = sampleNoodleRenderObject(arc, data.noodle, now, duration, context, data.leftHanded, arc.spawnBeat);
      const movementBeat = noodleMovementBeat(arc, now, noodle, duration);
      entry.mesh.visible = noodleObjectVisible(arc, now, movementBeat, noodle) && (noodle.dissolve ?? 1) > 0;
      if (!entry.mesh.visible) continue;
      const headAhead = Z_OFFSET + (arc.headBeat - movementBeat) * unitsPerBeat;
      this.position.set(0, NOTE_Y_OFFSET, -headAhead);
      this.quaternion.identity();
      this.noodleObjectTransform.applyWorldRotation(this.pose, arc.worldRotation);
      this.scale.set(1, 1, 1);
      const arcSpawnBeat = arc.headBeat - hjdBeats;
      const preJumpPosition =
        now < arcSpawnBeat && noodle.definitePosition !== undefined
          ? this.spawnPosition.set(0, NOTE_Y_OFFSET, -(Z_OFFSET + (arc.headBeat - arcSpawnBeat) * unitsPerBeat))
          : undefined;
      this.noodleObjectTransform.apply(
        this.pose,
        arc.noodle,
        noodle,
        0,
        0,
        data.leftHanded,
        arc.worldRotation,
        preJumpPosition,
      );
      entry.mesh.position.copy(this.position);
      entry.mesh.quaternion.copy(this.quaternion);
      entry.mesh.scale.copy(this.scale);
      const dissolve = entry.mesh.material.uniforms._NoodleDissolve;
      if (dissolve !== undefined) dissolve.value = noodle.dissolve ?? 1;
      const color = animatedNoodleColor(
        noodle.color,
        arc.customColor ?? (arc.colorIndex === 1 ? colors.rightNote : colors.leftNote),
      );
      this.arcColor.setRGB(...color).convertSRGBToLinear();
      shaderUniformValue(entry.mesh.material, '_ArcColor')?.set(
        this.arcColor.r,
        this.arcColor.g,
        this.arcColor.b,
        noodle.color?.[3] ?? 1,
      );
      const nowBeat = entry.mesh.material.uniforms._PlaybackBeat;
      const timeSeconds = entry.mesh.material.uniforms._ClockSeconds;
      const jumpBeats = entry.mesh.material.uniforms._JumpBeats;
      const travelPerBeat = entry.mesh.material.uniforms._TravelPerBeat;
      if (nowBeat !== undefined) nowBeat.value = movementBeat;
      if (timeSeconds !== undefined) timeSeconds.value = (now * 60) / data.songBpm;
      if (jumpBeats !== undefined) jumpBeats.value = hjdBeats;
      if (travelPerBeat !== undefined) travelPerBeat.value = unitsPerBeat;
    }
  }

  clear() {
    for (const group of this.instanceGroups) {
      this.root.remove(group.mesh);
      group.dispose();
    }
    for (const entry of this.arcEntries) {
      this.root.remove(entry.mesh);
      entry.mesh.geometry.dispose();
    }
    for (const material of this.ownedMaterials) material.dispose();
    this.noteBodies = this.arrows = this.decorativeArrows = this.arrowGlows = this.decorativeArrowGlows = [];
    this.circleGlows = this.links = [];
    this.bombs = this.wallCores = this.legacySolidWallCores = this.wallFrames = this.wallFakeGlows = null;
    this.wallCoreLowMaterial = this.wallCoreHighMaterial = null;
    this.wallCoreEntries = [];
    this.instanceGroups = [];
    this.arcEntries = [];
    this.noteReplayWindows = this.bombWindows = null;
    this.linkReplayWindows = null;
    this.wallWindows = this.arcWindows = null;
    this.ownedMaterials = [];
    this.noteColorMaterials = [];
    this.obstacleColorMaterials = [];
    this.noteLookStates.clear();
    this.hitLine.visible = false;
    this.hitboxes.begin();
    this.hitboxes.end();
    this.data = null;
    this.colors = null;
    this.objectBeat = Number.NaN;
  }

  dispose() {
    this.clear();
    this.root.remove(this.hitLine, this.hitboxes.root);
    this.hitboxes.dispose();
    this.hitLine.geometry.dispose();
    this.hitLine.material.dispose();
    this.noteReflection.dispose();
    this.sliderMistNoise.dispose();
    this.obstacleDisplacementNoise.dispose();
  }

  private composeAt(
    motion: NoteInstance | BombInstance | ChainLinkInstance,
    now: number,
    x: number,
    y: number,
    rotationDeg: number,
    terminalRetreat: boolean,
    movementState: SpawnState,
  ) {
    const distance = terminalRetreat
      ? noteJumpAheadDistance(motion, now, movementState)
      : aheadDistance(motion, now, movementState);
    this.position.set(x, y, -distance);
    this.quaternion.setFromAxisAngle(zAxis, rotationDeg * degToRad);
    this.noodleObjectTransform.applyWorldRotation(this.pose, motion.worldRotation);
    this.scale.set(1, 1, 1);
    this.matrix.compose(this.position, this.quaternion, this.scale);
  }

  private composeLookNoteAt(
    note: NoteInstance,
    now: number,
    x: number,
    y: number,
    noteTime: number,
    replayTime: number,
    data: MapRenderData,
    movementState: SpawnState,
    poseFrames: readonly ReplayPose[],
    currentHeadPosition: Vector3,
    replayView: ReplayView,
    timeControlled: boolean,
    noodle: NoodleTransform,
    context?: PointSampleContext,
  ) {
    const state = this.noteLookState(note, poseFrames);
    if (timeControlled) {
      if (replayTime < state.lastSampleTime) this.resetNoteLookState(state, note, poseFrames.length > 0);
    } else if (poseFrames.length > 0) {
      this.advanceReplayNoteLook(state, note, noteTime, replayTime, data, poseFrames, replayView, context);
    } else {
      this.advancePreviewNoteLook(state, note, noteTime, now, data, context);
    }

    this.composeAt(note, now, x, y, 0, true, movementState);
    const spawnBeat = currentSpawnBeat(note, movementState);
    const preJumpPosition =
      now < spawnBeat && noodle.definitePosition !== undefined
        ? this.spawnPosition.set(note.startX, note.startY, -aheadDistance(note, spawnBeat, movementState))
        : undefined;
    this.noodleObjectTransform.apply(
      this.pose,
      note.noodle,
      noodle,
      note.x,
      note.y,
      data.leftHanded,
      note.worldRotation,
      preJumpPosition,
      true,
    );
    const sampleTime = poseFrames.length > 0 ? replayTime : songBpmTimeToSeconds(now, data.songBpm);
    if (Math.abs(sampleTime - state.lastSampleTime) < 1e-6) {
      this.quaternion.copy(state.rotation);
    } else {
      this.noteLookRotation.apply(
        this.quaternion,
        state.rotation,
        this.quaternion,
        note.rotationDeg,
        noteTime,
        note.x,
        this.position,
        note.y,
        poseFrames.length > 0
          ? this.poseHeadPosition.set(
              currentHeadPosition.x,
              currentHeadPosition.y,
              currentHeadPosition.z - this.root.position.z,
            )
          : mapPlayerCenter,
        this.noodleObjectTransform.worldCorrection,
        (now - note.spawnBeat) / (note.hjdBeats * 2),
      );
      if (timeControlled) {
        state.rotation.copy(this.quaternion);
        state.lastSampleTime = replayTime;
      }
    }
    this.noodleObjectTransform.applyChildRotation(this.pose, this.quaternion);
  }

  private noteLookState(note: NoteInstance, poseFrames: readonly ReplayPose[]) {
    let state = this.noteLookStates.get(note);
    const usesReplayPoses = poseFrames.length > 0;
    if (state !== undefined) {
      if (state.usesReplayPoses !== usesReplayPoses) this.resetNoteLookState(state, note, usesReplayPoses);
      return state;
    }
    state = {
      rotation: new Quaternion(),
      nextPreviewBeat: note.spawnBeat,
      lastSampleTime: Number.NEGATIVE_INFINITY,
      finished: false,
      usesReplayPoses,
    };
    this.noteLookStates.set(note, state);
    return state;
  }

  private advanceReplayNoteLook(
    state: NoteLookState,
    note: NoteInstance,
    noteTime: number,
    replayTime: number,
    data: MapRenderData,
    poseFrames: readonly ReplayPose[],
    replayView: ReplayView,
    context?: PointSampleContext,
  ) {
    if (replayTime < state.lastSampleTime) this.resetNoteLookState(state, note, true);
    let poseIndex =
      state.lastSampleTime === Number.NEGATIVE_INFINITY
        ? findPoseIndex(poseFrames, songBpmTimeToSeconds(note.spawnBeat, data.songBpm), false)
        : findPoseIndex(poseFrames, state.lastSampleTime, true);
    while (!state.finished) {
      const frame = poseFrames[poseIndex];
      if (frame === undefined || frame.time > replayTime) return;
      if (frame.time >= noteTime) {
        state.finished = true;
        return;
      }
      const beat = secondsToSongBpmTime(frame.time, data.songBpm);
      this.composeLookNoteBaseAt(note, beat, data, context);
      replayView.headPositionForPose(
        frame.head,
        this.poseHeadPosition,
        {
          root: sampleNoodlePlayerTrack(data.noodle, 'Root', beat, context, data.leftHanded),
          head: sampleNoodlePlayerTrack(data.noodle, 'Head', beat, context, data.leftHanded),
        },
        data.leftHanded,
      );
      this.poseHeadPosition.z -= this.root.position.z;
      this.noteLookRotation.apply(
        state.rotation,
        state.rotation,
        this.quaternion,
        note.rotationDeg,
        noteTime,
        note.x,
        this.position,
        note.y,
        this.poseHeadPosition,
        this.noodleObjectTransform.worldCorrection,
        (beat - note.spawnBeat) / (note.hjdBeats * 2),
      );
      state.lastSampleTime = frame.time;
      poseIndex += 1;
    }
  }

  private resetNoteLookState(state: NoteLookState, note: NoteInstance, usesReplayPoses: boolean) {
    state.rotation.identity();
    state.nextPreviewBeat = note.spawnBeat;
    state.lastSampleTime = Number.NEGATIVE_INFINITY;
    state.finished = false;
    state.usesReplayPoses = usesReplayPoses;
  }

  private advancePreviewNoteLook(
    state: NoteLookState,
    note: NoteInstance,
    noteTime: number,
    now: number,
    data: MapRenderData,
    context?: PointSampleContext,
  ) {
    const step = secondsToSongBpmTime(1 / previewRotationFps, data.songBpm);
    while (!state.finished && state.nextPreviewBeat <= now) {
      if (state.nextPreviewBeat >= note.beat) {
        state.finished = true;
        return;
      }
      this.composeLookNoteBaseAt(note, state.nextPreviewBeat, data, context);
      this.noteLookRotation.apply(
        state.rotation,
        state.rotation,
        this.quaternion,
        note.rotationDeg,
        noteTime,
        note.x,
        this.position,
        note.y,
        mapPlayerCenter,
        this.noodleObjectTransform.worldCorrection,
        (state.nextPreviewBeat - note.spawnBeat) / (note.hjdBeats * 2),
      );
      state.lastSampleTime = songBpmTimeToSeconds(state.nextPreviewBeat, data.songBpm);
      state.nextPreviewBeat += step;
    }
  }

  private composeLookNoteBaseAt(note: NoteInstance, now: number, data: MapRenderData, context?: PointSampleContext) {
    const movementState = data.movementStateAt(now);
    const duration = currentHalfJumpDurationInBeats(note, movementState) * 2;
    const noodle = sampleNoodleRenderObject(note, data.noodle, now, duration, context, data.leftHanded);
    const movementBeat = noodleMovementBeat(note, now, noodle, duration);
    const jump = spawnProgress(note, movementBeat, movementState);
    const x = note.startX + (note.x - note.startX) * spawnFlipProgress(note, movementBeat, movementState);
    const y = note.noodle?.disableGravity
      ? note.y
      : note.startY +
        (note.y - note.startY) * jump +
        spawnFlipYOffset(note, movementBeat, note.flipYSide, movementState);
    this.composeAt(note, movementBeat, x, y, 0, true, movementState);
    const spawnBeat = currentSpawnBeat(note, movementState);
    const preJumpPosition =
      now < spawnBeat && noodle.definitePosition !== undefined
        ? this.spawnPosition.set(note.startX, note.startY, -aheadDistance(note, spawnBeat, movementState))
        : undefined;
    this.noodleObjectTransform.apply(
      this.pose,
      note.noodle,
      noodle,
      note.x,
      note.y,
      data.leftHanded,
      note.worldRotation,
      preJumpPosition,
      true,
    );
  }

  private setWallRootPosition(
    wall: WallInstance,
    center: readonly [number, number, number],
    reveal: number,
    lengthUnits: number,
    target: Vector3,
  ) {
    this.quaternion.setFromAxisAngle(yAxis, -wall.rotationDeg * degToRad);
    this.wallOffset.set(0, (wall.height * reveal) / 2, -Math.abs(lengthUnits) / 2).applyQuaternion(this.quaternion);
    return target.fromArray(center).sub(this.wallOffset);
  }
}

function wallReachesLanes(wall: WallInstance, matrix: Matrix4) {
  const box = matrix.elements;
  const placed = wall.noodle !== undefined || wall.worldRotation !== undefined;
  const x = placed ? box[12] : wall.x;
  const y = placed ? box[13] : wall.y + wall.height / 2;
  const halfWidth = placed ? (Math.abs(box[0]) + Math.abs(box[4]) + Math.abs(box[8])) / 2 : wall.width / 2;
  const halfHeight = placed ? (Math.abs(box[1]) + Math.abs(box[5]) + Math.abs(box[9])) / 2 : wall.height / 2;
  return (
    Math.abs(x) - halfWidth < laneHalfWidth - laneTolerance &&
    y + halfHeight > laneTolerance &&
    y - halfHeight < laneHeight - laneTolerance
  );
}

function findPoseIndex(frames: readonly ReplayPose[], time: number, strict: boolean) {
  let low = 0;
  let high = frames.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    const frame = frames[middle];
    if (frame !== undefined && (strict ? frame.time <= time : frame.time < time)) low = middle + 1;
    else high = middle;
  }
  return low;
}
