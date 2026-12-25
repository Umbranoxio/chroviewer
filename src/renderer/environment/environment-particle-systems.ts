import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Texture,
} from 'three';

import { additive, materialFogUniforms } from '../materials/shared';
import { FOG_CHUNK } from '../shaders/chunks';
import type { EnvironmentMaterialContext } from './materials/material-context';
import {
  particleEmitterPositionProperty,
  particleEmitterRadiusProperty,
  particleEmitterRotationProperty,
  particleEmitterScaleProperty,
  particleEmitterTypeProperty,
  type EnvironmentParticleSystemData,
} from './types';

export const DUST_PARTICLES = 'DustPS';
export const FOG_PARTICLES = 'BigSmokePS';

const hemisphereEmitter = 2;
const fogRotationSpeed = Math.PI / 180;
const fogSoftness = 0.205;

export function createEnvironmentParticles(system: EnvironmentParticleSystemData, context: EnvironmentMaterialContext) {
  const texture = context.textures?.get(system.texture);
  if (texture === undefined) return null;
  const particles =
    system.name === FOG_PARTICLES
      ? new Mesh(fogGeometry(system), fogMaterial(system, texture, context))
      : new Points(particleGeometry(system), particleMaterial(system, texture, context));
  particles.name = system.name;
  particles.frustumCulled = false;
  particles.renderOrder = system.sortingOrder;
  return particles;
}

function particleUniforms(
  system: EnvironmentParticleSystemData,
  texture: Texture,
  context: EnvironmentMaterialContext,
) {
  return {
    _MainTex: { value: texture },
    _StartAlpha: { value: system.startAlpha * system.alphaMultiplier },
    _SongTime: context.songTime ?? { value: 0 },
    _Cycle: { value: system.maxParticles / system.rate },
    _Prewarm: { value: system.prewarm ? 1 : 0 },
  };
}

function particleMaterial(
  system: EnvironmentParticleSystemData,
  texture: Texture,
  context: EnvironmentMaterialContext,
) {
  const viewport = new Vector2();
  const viewportHeight = { value: 1 };
  const material = new ShaderMaterial({
    vertexShader: PARTICLE_VERT,
    fragmentShader: particleFragmentShader(system),
    uniforms: { ...particleUniforms(system, texture, context), _ViewportHeight: viewportHeight },
    depthWrite: false,
    ...additive,
  });
  material.onBeforeRender = (renderer) => {
    viewportHeight.value = renderer.getDrawingBufferSize(viewport).y;
  };
  return material;
}

function fogMaterial(system: EnvironmentParticleSystemData, texture: Texture, context: EnvironmentMaterialContext) {
  return new ShaderMaterial({
    vertexShader: FOG_VERT,
    fragmentShader: fogFragmentShader(system),
    uniforms: {
      ...materialFogUniforms(context.fog),
      ...particleUniforms(system, texture, context),
      _SceneDepth: context.sceneDepth,
    },
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    ...additive,
  });
}

const PARTICLE_AGE_CHUNK = /* glsl */ `
attribute float particleStart;
attribute float particleLifetime;
uniform float _SongTime;
uniform float _Cycle;
uniform float _Prewarm;
float particleAge() {
  float elapsed = _SongTime - particleStart;
  if (_Prewarm != 0.0) elapsed = mod(elapsed, _Cycle);
  if (elapsed < 0.0) return -1.0;
  float age = mod(elapsed, _Cycle);
  return age < particleLifetime ? age : -1.0;
}
`;

const PARTICLE_VERT = /* glsl */ `
attribute vec3 particleVelocity;
attribute float particleSize;
attribute float particleRotation;
uniform float _ViewportHeight;
varying float vProgress;
varying float vRotation;
${PARTICLE_AGE_CHUNK}
void main() {
  float age = particleAge();
  vec4 viewPosition = modelViewMatrix * vec4(position + particleVelocity * age, 1.0);
  gl_Position = projectionMatrix * viewPosition;
  gl_PointSize = step(0.0, age) * particleSize * projectionMatrix[1][1] * _ViewportHeight * 0.5
    / max(-viewPosition.z, 0.001);
  vProgress = age / particleLifetime;
  vRotation = particleRotation;
}
`;

const FOG_VERT = /* glsl */ `
attribute float particleSize;
attribute float particleRotation;
attribute vec3 particleAxis;
varying float vProgress;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec4 vScreenPos;
varying vec2 vDepthProjection;
${PARTICLE_AGE_CHUNK}
void main() {
  float age = particleAge();
  float angle = particleRotation + age * ${fogRotationSpeed};
  vec3 rotated = position * cos(angle) + cross(particleAxis, position) * sin(angle)
    + particleAxis * dot(particleAxis, position) * (1.0 - cos(angle));
  vec4 worldPosition = modelMatrix * vec4(rotated * particleSize * step(0.0, age), 1.0);
  vProgress = age / particleLifetime;
  vUv = uv;
  vWorldPos = worldPosition.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
  vScreenPos = vec4((gl_Position.xy + gl_Position.ww) * 0.5, gl_Position.zw);
  vDepthProjection = vec2(projectionMatrix[2][2], projectionMatrix[3][2]);
}
`;

function alphaCurve(keys: readonly [number, number][]) {
  const [first, ...rest] = keys;
  if (first === undefined) return 'float particleAlpha(float t) { return 1.0; }';
  const lines = rest.map(([time, value], index) => {
    const from = keys[index]?.[0] ?? 0;
    const amount = `clamp((t - ${from.toFixed(7)}) / ${Math.max(time - from, 1e-6).toFixed(7)}, 0.0, 1.0)`;
    return `alpha = mix(alpha, ${value.toFixed(7)}, ${amount});`;
  });
  return `float particleAlpha(float t) {
  float alpha = ${first[1].toFixed(7)};
  ${lines.join('\n  ')}
  return alpha;
}`;
}

function particleFragmentShader(system: EnvironmentParticleSystemData) {
  return /* glsl */ `
uniform sampler2D _MainTex;
uniform float _StartAlpha;
varying float vProgress;
varying float vRotation;
${alphaCurve(system.alphaKeys)}
void main() {
  float sine = sin(vRotation);
  float cosine = cos(vRotation);
  vec2 uv = mat2(cosine, -sine, sine, cosine) * (gl_PointCoord - 0.5) + 0.5;
  float alpha = texture2D(_MainTex, uv).${system.alphaChannelRed ? 'r' : 'a'} * _StartAlpha * particleAlpha(vProgress);
  ${system.squareAlpha ? 'alpha *= min(alpha, 1.0);' : ''}
  if (alpha <= 0.0001) discard;
  gl_FragColor = ${system.bloom ? 'vec4(vec3(alpha), alpha * alpha)' : 'vec4(vec3(alpha * alpha), 0.0)'};
  #include <colorspace_fragment>
}
`;
}

function fogFragmentShader(system: EnvironmentParticleSystemData) {
  return /* glsl */ `
uniform sampler2D _MainTex;
uniform sampler2D _SceneDepth;
uniform float _StartAlpha;
varying float vProgress;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec4 vScreenPos;
varying vec2 vDepthProjection;
${FOG_CHUNK}
${alphaCurve(system.alphaKeys)}
void main() {
  float alpha = texture2D(_MainTex, vUv).r * _StartAlpha * particleAlpha(vProgress) * chroHeightFog(vWorldPos);
  float depth = texture2D(_SceneDepth, vScreenPos.xy / vScreenPos.w).r * 2.0 - 1.0;
  float sceneDistance = vDepthProjection.y / (depth + vDepthProjection.x);
  alpha *= clamp((sceneDistance - vScreenPos.w) * ${fogSoftness}, 0.0, 1.0);
  gl_FragColor = vec4(chroFogColor(vScreenPos).rgb * alpha, 0.0);
  #include <colorspace_fragment>
}
`;
}

function random(index: number, salt: number) {
  const value = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43_758.5453;
  return value - Math.floor(value);
}

function between([minimum, maximum]: readonly [number, number], index: number, salt: number) {
  return minimum + (maximum - minimum) * random(index, salt);
}

function perParticle(system: EnvironmentParticleSystemData, sample: (index: number) => number[]) {
  return Array.from({ length: system.maxParticles }, (_, index) => sample(index)).flat();
}

function timingAttributes(system: EnvironmentParticleSystemData) {
  return {
    particleStart: perParticle(system, (index) => [index / system.rate]),
    particleLifetime: perParticle(system, (index) => [between(system.lifetime, index, 4)]),
    particleSize: perParticle(system, (index) => [between(system.size, index, 5)]),
    particleRotation: perParticle(system, (index) => [between(system.rotationRange, index, 6)]),
  };
}

function particleGeometry(system: EnvironmentParticleSystemData) {
  const [pitch, yaw, roll] = system[particleEmitterRotationProperty];
  const degrees = Math.PI / 180;
  const emitterRotation = new Quaternion().setFromEuler(new Euler(pitch * degrees, yaw * degrees, roll * degrees));
  const emitterScale = new Vector3(...system[particleEmitterScaleProperty]);
  const emitterPosition = new Vector3(...system[particleEmitterPositionProperty]);
  const vector = new Vector3();
  const geometry = new BufferGeometry();
  const positions = perParticle(system, (index) => {
    setRandomUnitVector(vector, index, 0);
    if (system[particleEmitterTypeProperty] === hemisphereEmitter) vector.z = -Math.abs(vector.z);
    return vector
      .multiplyScalar(system[particleEmitterRadiusProperty] * Math.cbrt(random(index, 2)))
      .multiply(emitterScale)
      .applyQuaternion(emitterRotation)
      .add(emitterPosition)
      .toArray();
  });
  const velocities = perParticle(system, (index) => {
    setRandomUnitVector(vector, index, 7);
    return vector.multiplyScalar(between(system.speed, index, 3)).toArray();
  });
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('particleVelocity', new Float32BufferAttribute(velocities, 3));
  for (const [name, values] of Object.entries(timingAttributes(system))) {
    geometry.setAttribute(name, new Float32BufferAttribute(values, 1));
  }
  return geometry;
}

function fogGeometry(system: EnvironmentParticleSystemData) {
  const box = new BoxGeometry();
  const axis = new Vector3();
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(box.index);
  geometry.setAttribute('position', box.getAttribute('position'));
  geometry.setAttribute('uv', box.getAttribute('uv'));
  geometry.instanceCount = system.maxParticles;
  const axes = perParticle(system, (index) => {
    setRandomUnitVector(axis, index, 0);
    return axis.toArray();
  });
  geometry.setAttribute('particleAxis', new InstancedBufferAttribute(new Float32Array(axes), 3));
  for (const [name, values] of Object.entries(timingAttributes(system))) {
    geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(values), 1));
  }
  return geometry;
}

function setRandomUnitVector(target: Vector3, index: number, salt: number) {
  const y = random(index, salt) * 2 - 1;
  const angle = random(index, salt + 1) * Math.PI * 2;
  const radius = Math.sqrt(1 - y * y);
  target.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
}
