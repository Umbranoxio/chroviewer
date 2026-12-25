import {
  AddEquation,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  OneFactor,
  ShaderMaterial,
  SrcAlphaFactor,
  Vector3,
  ZeroFactor,
} from 'three';

import { songBpmTimeToSeconds } from '../../core/beatmap/bpm';
import type { ColorScheme, Rgb } from '../../core/colors';
import type { ChainLinkInstance, MapRenderData, NoteInstance } from '../../core/placement/map-render-data';
import type { ReplayVector3 } from '../../core/replay/types';
import type { CutParticleSettings } from '../../core/viewer-settings';
import { linearColor } from '../materials/shared';
import { MAIN_ONLY_LAYER } from '../mirror/planar-mirror';

interface EmitterConfig {
  noteCount: number;
  linkCount: number;
  lifetime: readonly [number, number];
  fixedLifetime: boolean;
  shader: string;
}

interface Cut {
  time: number;
  seed: number;
  position: Vector3;
  right: Vector3;
  up: Vector3;
  colorIndex: number;
  customColor?: Rgb;
  isLink: boolean;
  lifetimeScale: number;
}

interface Burst {
  cut: Cut;
  count: number;
}

const liveParticleLimit = 490;
const burstStride = 16;
const dampenRate = (dampen: number) => (-Math.log(1 - dampen) * 30).toFixed(4);

const SLASH: EmitterConfig = {
  noteCount: 148,
  linkCount: 49,
  lifetime: [0.82, 1.18],
  fixedLifetime: false,
  shader: /* glsl */ `
const float lengthScale = 1.0;
const vec2 speedRange = vec2(5.1, 14.8);
const vec3 alphaTimes = vec3(0.0, 0.032, 1.0);
void emit(float index, vec4 noise, vec3 randomDirection, out vec3 origin, out vec3 direction) {
  float angle = radians(41.0 + 128.0 * index / burstShape.y);
  vec3 radial = burstRight * cos(angle) + burstUp * sin(angle);
  origin = burstOrigin.xyz - burstUp * 0.196 + radial * 0.49 * sqrt(noise.x);
  direction = normalize(mix(radial, randomDirection, 0.052));
}
vec2 travel(float speed, float age) {
  float decay = exp(-${dampenRate(0.295)} * age);
  return vec2(age + (speed - 1.0) * (1.0 - decay) / ${dampenRate(0.295)}, 1.0 + (speed - 1.0) * decay);
}
vec3 turbulence(vec3 p) {
  return 0.5 * vec3(
    sin(p.y * 3.9 + 1.3) + sin(p.z * 5.1 + 4.1),
    sin(p.z * 4.3 + 2.7) + sin(p.x * 5.3 + 0.6),
    sin(p.x * 3.7 + 5.2) + sin(p.y * 4.9 + 3.4)
  );
}
`,
};

const EXPLOSION: EmitterConfig = {
  noteCount: 49,
  linkCount: 20,
  lifetime: [0.31, 0.59],
  fixedLifetime: true,
  shader: /* glsl */ `
const float lengthScale = 3.0;
const vec2 speedRange = vec2(8.1, 9.9);
const vec3 alphaTimes = vec3(0.04, 0.07, 1.0);
void emit(float index, vec4 noise, vec3 randomDirection, out vec3 origin, out vec3 direction) {
  direction = randomDirection;
  origin = burstOrigin.xyz + direction * 0.245 * pow(noise.x, 1.0 / 3.0);
}
vec2 travel(float speed, float age) {
  float decay = exp(-${dampenRate(0.49)} * age);
  float drag = exp(-age);
  return vec2(1.0 - drag + (speed - 1.0) * (1.0 - decay) / ${dampenRate(0.49)}, drag + (speed - 1.0) * decay);
}
vec3 turbulence(vec3 p) {
  return vec3(0.0);
}
`,
};

export class CutParticles {
  readonly root = new Group();
  private readonly slash = new CutEmitter(SLASH);
  private readonly explosion = new CutEmitter(EXPLOSION);
  private readonly emitters = [this.slash, this.explosion];

  constructor() {
    this.root.add(this.slash.mesh, this.explosion.mesh);
  }

  setMap(data: MapRenderData | null) {
    const cuts = data === null ? [] : replayCuts(data);
    for (const emitter of this.emitters) emitter.setCuts(cuts);
  }

  setSettings(settings: CutParticleSettings) {
    this.slash.setMultiplier(settings.slashParticles);
    this.explosion.setMultiplier(settings.explosionParticles);
  }

  update(time: number, colors: ColorScheme) {
    for (const emitter of this.emitters) emitter.update(time, colors);
  }

  dispose() {
    for (const emitter of this.emitters) emitter.dispose();
  }
}

class CutEmitter {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private bursts: Burst[] = [];
  private multiplier = 1;
  private capacity = 1;
  private buffer = new InstancedInterleavedBuffer(new Float32Array(burstStride), burstStride);

  constructor(private readonly config: EmitterConfig) {
    this.mesh = new Mesh(new InstancedBufferGeometry(), sparkMaterial(config));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.layers.set(MAIN_ONLY_LAYER);
    this.rebuild();
  }

  private get maximumLifetime() {
    return this.config.lifetime[1] * (this.config.fixedLifetime ? 1 : 2);
  }

  setCuts(cuts: readonly Cut[]) {
    this.bursts = limitLiveParticles(cuts, this.config);
    let { capacity } = this;
    let first = 0;
    this.bursts.forEach(({ cut }, index) => {
      while (cut.time - (this.bursts[first]?.cut.time ?? cut.time) > this.maximumLifetime) first += 1;
      capacity = Math.max(capacity, index - first + 1);
    });
    if (capacity === this.capacity) return;
    this.capacity = capacity;
    this.rebuild();
  }

  setMultiplier(multiplier: number) {
    this.multiplier = multiplier;
    this.rebuild();
  }

  private get particlesPerBurst() {
    return Math.max(Math.round(this.config.noteCount * this.multiplier), 1);
  }

  private rebuild() {
    this.mesh.geometry.dispose();
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([0, -0.5, 0, 0, 0.5, 0, 1, -0.5, 0, 1, 0.5, 0], 3));
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    this.buffer = new InstancedInterleavedBuffer(
      new Float32Array(this.capacity * burstStride),
      burstStride,
      this.particlesPerBurst,
    );
    this.buffer.setUsage(DynamicDrawUsage);
    geometry.setAttribute('burstOrigin', new InterleavedBufferAttribute(this.buffer, 4, 0));
    geometry.setAttribute('burstRight', new InterleavedBufferAttribute(this.buffer, 3, 4));
    geometry.setAttribute('burstUp', new InterleavedBufferAttribute(this.buffer, 3, 7));
    geometry.setAttribute('burstColor', new InterleavedBufferAttribute(this.buffer, 3, 10));
    geometry.setAttribute('burstShape', new InterleavedBufferAttribute(this.buffer, 3, 13));
    geometry.instanceCount = 0;
    this.mesh.geometry = geometry;
    const perBurst = this.mesh.material.uniforms._PerBurst;
    if (perBurst !== undefined) perBurst.value = this.particlesPerBurst;
  }

  update(time: number, colors: ColorScheme) {
    let used = 0;
    if (this.multiplier > 0) {
      const noteColors = [linearColor(colors.leftNote), linearColor(colors.rightNote)];
      for (let index = burstsUntil(this.bursts, time) - 1; index >= 0 && used < this.capacity; index -= 1) {
        const burst = this.bursts[index];
        if (burst === undefined || time - burst.cut.time > this.maximumLifetime) break;
        const { cut, count } = burst;
        const color = cut.customColor === undefined ? noteColors[cut.colorIndex] : linearColor(cut.customColor);
        if (color === undefined) continue;
        this.buffer.array.set(
          [
            ...cut.position.toArray(),
            time - cut.time,
            ...cut.right.toArray(),
            ...cut.up.toArray(),
            ...color.toArray(),
            cut.seed,
            Math.round(count * this.multiplier),
            this.config.fixedLifetime ? 1 : cut.lifetimeScale,
          ],
          used * burstStride,
        );
        used += 1;
      }
    }
    this.mesh.visible = used > 0;
    this.mesh.geometry.instanceCount = used * this.particlesPerBurst;
    if (used > 0) this.buffer.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

function replayCuts(data: MapRenderData): Cut[] {
  const seconds = (beat: number) => songBpmTimeToSeconds(beat, data.songBpm);
  const nextBeats = [0, 1].map((colorIndex) => {
    const notes = data.notes.filter((note) => note.colorIndex === colorIndex);
    const beats = [...new Set(notes.map((note) => note.beat))].sort((left, right) => left - right);
    return new Map(beats.map((beat, index) => [beat, beats[index + 1]]));
  });

  const cuts: Cut[] = [];
  function add(note: NoteInstance | ChainLinkInstance, isLink: boolean, timeToNextNote: number) {
    const event = note.replayCut;
    if (event?.eventType !== 1) return;
    const forward = sceneVector(event.cutNormal).normalize();
    const direction = sceneVector(event.saberDirection).normalize();
    const right = new Vector3().crossVectors(forward, direction);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    cuts.push({
      time: event.time,
      seed: Math.floor(event.time * 1000) * 2 + note.colorIndex,
      position: sceneVector(event.cutPoint),
      right,
      up: direction,
      colorIndex: note.colorIndex,
      customColor: note.customColor,
      isLink,
      lifetimeScale: Math.min(Math.max(timeToNextNote + 0.1, 0.5), 2),
    });
  }

  for (const note of data.notes) {
    const next = nextBeats[note.colorIndex]?.get(note.beat);
    add(note, false, next === undefined ? Number.POSITIVE_INFINITY : seconds(next) - seconds(note.beat));
  }
  for (const link of data.chainLinks) add(link, true, link.beat >= link.movementEndBeat ? 1 : 0.4);
  return cuts.sort((left, right) => left.time - right.time);
}

function limitLiveParticles(cuts: readonly Cut[], config: EmitterConfig) {
  const [minimum, maximum] = config.lifetime;
  const bursts: Burst[] = [];
  for (const cut of cuts) {
    let live = 0;
    for (let index = bursts.length - 1; index >= 0; index -= 1) {
      const burst = bursts[index];
      if (burst === undefined || cut.time - burst.cut.time > maximum * 2) break;
      const age = (cut.time - burst.cut.time) / (config.fixedLifetime ? 1 : burst.cut.lifetimeScale);
      live += burst.count * Math.min(Math.max((maximum - age) / (maximum - minimum), 0), 1);
    }
    const count = Math.min(cut.isLink ? config.linkCount : config.noteCount, liveParticleLimit - live);
    if (count >= 1) bursts.push({ cut, count });
  }
  return bursts;
}

function burstsUntil(bursts: readonly Burst[], time: number) {
  let low = 0;
  let high = bursts.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((bursts[middle]?.cut.time ?? Number.POSITIVE_INFINITY) <= time) low = middle + 1;
    else high = middle;
  }
  return low;
}

function sceneVector({ x, y, z }: ReplayVector3) {
  return new Vector3(x, y, -z);
}

function sparkMaterial(config: EmitterConfig) {
  return new ShaderMaterial({
    vertexShader: sparkVertexShader(config),
    fragmentShader: SPARK_FRAG,
    uniforms: { _PerBurst: { value: 1 } },
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: SrcAlphaFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  });
}

function sparkVertexShader({ lifetime: [minimum, maximum], shader }: EmitterConfig) {
  return /* glsl */ `
attribute vec4 burstOrigin;
attribute vec3 burstRight;
attribute vec3 burstUp;
attribute vec3 burstColor;
attribute vec3 burstShape;
uniform int _PerBurst;
varying vec2 vUv;
varying vec4 vColor;
vec4 hash(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec4(uvec4(v, v.x ^ (v.y >> 8u)) >> 8u) / 16777216.0;
}
${shader}
void main() {
  int index = gl_InstanceID % _PerBurst;
  uvec3 seed = uvec3(uint(index), uint(burstShape.x), 0u);
  vec4 noise = hash(seed);
  vec4 directionNoise = hash(seed + uvec3(0u, 0u, 1u));
  float age = burstOrigin.w;
  float progress = age / (mix(${minimum.toFixed(2)}, ${maximum.toFixed(2)}, noise.y) * burstShape.z);
  if (float(index) >= burstShape.y || progress >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float height = directionNoise.x * 2.0 - 1.0;
  float turn = directionNoise.y * 6.2831853;
  vec3 randomDirection = vec3(vec2(cos(turn), sin(turn)) * sqrt(1.0 - height * height), height);
  vec3 origin;
  vec3 direction;
  emit(float(index), noise, randomDirection, origin, direction);
  float speed = mix(speedRange.x, speedRange.y, noise.z);
  vec2 motion = travel(speed, age);
  vec3 drift = vec3(0.0);
  float stepSize = age / 5.0;
  for (int i = 0; i < 5; i++) {
    float distance = travel(speed, (float(i) + 0.5) * stepSize).x;
    drift += turbulence(origin + direction * distance + drift) * stepSize;
  }
  vec3 head = origin + direction * motion.x + drift;
  vec3 velocity = direction * motion.y + turbulence(head);
  vec3 tail = head - velocity * 0.049 - normalize(velocity) * 0.0148 * lengthScale;

  vec3 viewHead = (modelViewMatrix * vec4(head, 1.0)).xyz;
  vec3 viewTail = (modelViewMatrix * vec4(tail, 1.0)).xyz;
  vec3 side = cross(viewHead - viewTail, isOrthographic ? vec3(0.0, 0.0, 1.0) : viewHead);
  vec3 viewPosition = mix(viewHead, viewTail, position.x);
  viewPosition += side / max(length(side), 1e-6) * position.y * 0.0148;
  gl_Position = projectionMatrix * vec4(viewPosition, 1.0);

  float fadeIn = clamp((progress - alphaTimes.x) / (alphaTimes.y - alphaTimes.x), 0.0, 1.0);
  float fadeOut = 1.0 - clamp((progress - alphaTimes.y) / (alphaTimes.z - alphaTimes.y), 0.0, 1.0);
  float closeToCamera = isOrthographic ? 1.0 : clamp((-viewPosition.z - 0.5) * 0.5, 0.0, 1.0);
  vUv = vec2(position.x, position.y * 2.0);
  vColor = vec4(burstColor, 1.48 * min(fadeIn, fadeOut) * closeToCamera);
}
`;
}

const SPARK_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
void main() {
  float shape = 0.83 * smoothstep(0.0, 0.03, vUv.x) * (1.0 - smoothstep(0.1, 0.95, vUv.x))
    * (1.0 - smoothstep(0.0, 1.0, abs(vUv.y)));
  float alpha = vColor.a * shape;
  alpha *= min(alpha, 1.0);
  gl_FragColor = vec4(min(vColor.rgb * alpha + alpha * alpha, 1.0), min(alpha, 1.0));
  #include <colorspace_fragment>
}
`;
