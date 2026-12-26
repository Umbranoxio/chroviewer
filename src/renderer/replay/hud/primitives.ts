import {
  ConstantAlphaFactor,
  CustomBlending,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SrcAlphaFactor,
  ZeroFactor,
  type ColorRepresentation,
  type MaterialParameters,
} from 'three';
import { createTextDerivedMaterial, Text } from 'troika-three-text';
import { createDerivedMaterial } from 'troika-three-utils';

const tekoFontUrl = `${import.meta.env.BASE_URL}fonts/teko-medium.ttf`;
const unclipped = [-Infinity, -Infinity, Infinity, Infinity];
export const HUD_BATCH_SIZE = 32;

function hudBlending(glow: boolean): MaterialParameters {
  return {
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: glow ? ConstantAlphaFactor : ZeroFactor,
    blendDstAlpha: glow ? OneMinusSrcAlphaFactor : OneFactor,
    blendAlpha: glow ? 0.55 : 0,
  };
}

export function flyingScoreMaterial(color: ColorRepresentation = 0xffffff, glow = true) {
  return new MeshBasicMaterial({ color, ...hudBlending(glow) });
}

function batchMaterial(glow: boolean) {
  const text = createTextDerivedMaterial(
    new ShaderMaterial({
      ...hudBlending(glow),
      side: DoubleSide,
      vertexShader: `
        attribute float slot;
        uniform mat4 transforms[${HUD_BATCH_SIZE}];
        uniform vec4 colours[${HUD_BATCH_SIZE}];
        flat varying int vShape;
        flat varying int vSlot;
        varying vec3 vTint;
        void projectQuad(vec3 point) {
          vSlot = int(slot);
          vTint = colours[vSlot].rgb;
          vec4 mvPosition = transforms[vSlot] * vec4(point, 1.0);
          gl_Position = projectionMatrix * mvPosition;
        }
        void main() {
          vShape = 0;
          projectQuad(position);
        }
      `,
      fragmentShader: `
        uniform vec4 colours[${HUD_BATCH_SIZE}];
        flat varying int vShape;
        flat varying int vSlot;
        varying vec3 vTint;
        void main() {
          gl_FragColor = vec4(vTint, colours[vSlot].a);
        }
      `,
    }),
  );
  return createDerivedMaterial(text, {
    chained: true,
    vertexMainIntro: `
      if (aTroikaGlyphIndex < 0.0) {
        vShape = int(aTroikaGlyphIndex);
        projectQuad(position);
        return;
      }
    `,
    fragmentMainIntro: `
      if (vShape != -2 && !gl_FrontFacing) discard;
      if (vShape < 0) {
        gl_FragColor = colours[vSlot];
        return;
      }
    `,
  });
}

export const plainHudMaterial = batchMaterial(false);
export const glowingHudMaterial = batchMaterial(true);
let liveTexts = 0;

export function rankFor(accuracy: number) {
  if (accuracy >= 0.9) return 'SS';
  if (accuracy >= 0.8) return 'S';
  if (accuracy >= 0.65) return 'A';
  if (accuracy >= 0.5) return 'B';
  if (accuracy >= 0.35) return 'C';
  if (accuracy >= 0.2) return 'D';
  return 'E';
}

let syncingHudTexts = 0;

export function hudTextSyncing() {
  return syncingHudTexts > 0;
}

export function hudText(
  text: string,
  fontSize: number,
  position: [number, number, number],
  anchorY: 'middle' | 'top' | 'bottom-baseline' = 'middle',
  anchorX: 'center' | 'left' | 'right' = 'center',
  glow = false,
  sync = true,
) {
  const mesh = new Text();
  mesh.material = glow ? glowingHudMaterial : plainHudMaterial;
  liveTexts++;
  mesh.text = text;
  mesh.font = tekoFontUrl;
  mesh.fontSize = fontSize;
  mesh.clipRect = unclipped;
  mesh.color = 0xffffff;
  mesh.fillOpacity = 1;
  mesh.anchorX = anchorX;
  mesh.anchorY = anchorY;
  mesh.textAlign = 'center';
  mesh.depthOffset = 0;
  mesh.position.set(...position);
  mesh.renderOrder = 1000;
  mesh.addEventListener('syncstart', () => {
    syncingHudTexts++;
  });
  const finishSync = () => {
    syncingHudTexts--;
  };
  mesh.addEventListener('synccomplete', finishSync);
  mesh.addEventListener('syncerror', finishSync);
  if (sync) mesh.sync();
  return mesh;
}

export function setHudText(mesh: Text, text: string) {
  if (mesh.text === text) return;
  mesh.text = text;
  mesh.sync();
}

export function disposeHudText(text: Text) {
  text.dispose();
  if (--liveTexts === 0) {
    plainHudMaterial.dispose();
    glowingHudMaterial.dispose();
  }
}

export function italicizeHudText(mesh: Text) {
  const { x, y, z } = mesh.position;
  mesh.matrix.set(1, 0.2, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1);
  mesh.matrixAutoUpdate = false;
}

export function hudMesh(
  geometry: PlaneGeometry,
  opacity?: number,
  color?: number,
): Mesh<PlaneGeometry, MeshBasicMaterial>;
export function hudMesh(
  geometry: RingGeometry,
  opacity?: number,
  color?: number,
): Mesh<RingGeometry, MeshBasicMaterial>;
export function hudMesh(geometry: PlaneGeometry | RingGeometry, opacity = 1, color = 0xffffff) {
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color, opacity, ...hudBlending(false) }));
  mesh.renderOrder = 1000;
  return mesh;
}

interface ReplayDurationSource {
  poses: { time: number }[];
  notes: { time: number }[];
  scores: { time: number }[];
  walls: { exitTime: number }[];
}

export function replayDuration(replay: ReplayDurationSource, songDuration: number | null = null) {
  if (songDuration !== null) return songDuration;
  return Math.max(
    replay.poses.at(-1)?.time ?? 0,
    replay.notes.at(-1)?.time ?? 0,
    replay.scores.at(-1)?.time ?? 0,
    replay.walls.at(-1)?.exitTime ?? 0,
  );
}
