import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  RawShaderMaterial,
  Vector3,
  Vector4,
  type Material,
  type Object3D,
} from 'three';

import type { Rgb } from '../../core/colors';
import { linearColor } from '../materials/shared';
import type { ConvertedSaber } from './schema';

const rows = 60;
const minimumBlurSpeed = 2.5;

export interface CustomTrailStyle {
  duration: number | null;
  width: number | null;
  white: number;
}

const authoredStyle: CustomTrailStyle = { duration: null, width: null, white: 0.03 };

interface TrailSample {
  time: number;
  center: Vector3;
  axis: Vector3;
}

export function createCustomTrail(
  source: ConvertedSaber['trails'][number][number],
  material: Material,
  start: Object3D,
  end: Object3D,
  style: CustomTrailStyle = authoredStyle,
) {
  const { width, white: whiteDuration } = style;
  const duration = style.duration ?? source.duration;
  const geometry = new BufferGeometry();
  const position = new Float32BufferAttribute(new Float32Array(rows * 6), 3);
  const uv = new Float32BufferAttribute(new Float32Array(rows * 4), 2);
  const color = new Float32BufferAttribute(new Float32Array(rows * 8), 4);
  geometry.setAttribute('position', position);
  geometry.setAttribute('in_POSITION0', position);
  geometry.setAttribute('uv', uv);
  geometry.setAttribute('in_TEXCOORD0', uv);
  geometry.setAttribute('color', color);
  geometry.setAttribute('in_COLOR0', color);
  const indices = [];
  for (let i = 0; i < rows - 1; i++) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const tint = new Vector4(1, 1, 1, 1);
  const samples: TrailSample[] = [];
  const center = new Vector3();
  const previousCenter = new Vector3();
  const axis = new Vector3();

  function sampleAt(time: number): TrailSample {
    const base = start.getWorldPosition(new Vector3());
    const tip = end.getWorldPosition(new Vector3());
    mesh.parent?.worldToLocal(base);
    mesh.parent?.worldToLocal(tip);
    const authoredWidth = base.distanceTo(tip);
    if (width !== null && authoredWidth > 0) base.lerpVectors(tip, base, width / authoredWidth);
    return { time, center: base.clone().add(tip).multiplyScalar(0.5), axis: tip.sub(base) };
  }

  return {
    mesh,
    duration,
    clear() {
      samples.length = 0;
      geometry.setDrawRange(0, 0);
    },
    add(time: number) {
      if (time > (samples.at(-1)?.time ?? Number.NEGATIVE_INFINITY)) samples.push(sampleAt(time));
    },
    setColor(rgb: Rgb) {
      const values = source.customColor ? source.color : [...rgb, 1];
      tint.set(...source.multiplier).multiply(new Vector4(...values));
      if (!(material instanceof RawShaderMaterial)) return;
      const uniform = material.uniforms._Color;
      if (uniform?.value instanceof Vector4) {
        const { r, g, b } = linearColor([tint.x, tint.y, tint.z]);
        uniform.value.set(r, g, b, tint.w);
      }
    },
    update(time: number) {
      if (duration === 0) return;
      while (samples[1] !== undefined && time - samples[1].time >= duration) samples.shift();
      const head = sampleAt(time);
      const points = [head, ...samples.filter((sample) => sample.time < time).toReversed()];
      const oldest = points.at(-1);
      const next = points.at(-2);
      const cutoff = time - duration;
      if (oldest !== undefined && next !== undefined && oldest.time < cutoff) {
        const amount = (cutoff - next.time) / (oldest.time - next.time);
        points[points.length - 1] = {
          time: cutoff,
          center: next.center.clone().lerp(oldest.center, amount),
          axis: next.axis.clone().lerp(oldest.axis, amount),
        };
      }
      const distances = [0];
      for (let i = 1; i < points.length; i++) {
        const point = points[i] ?? head;
        distances.push((distances[i - 1] ?? 0) + point.center.distanceTo((points[i - 1] ?? head).center));
      }
      const total = distances.at(-1) ?? 0;
      if (total < 1e-5) {
        geometry.setDrawRange(0, 0);
        return;
      }
      const halfWidth = head.axis.length() / 2;
      let segment = 0;
      for (let row = 0; row < rows; row++) {
        const distance = (total * row) / (rows - 1);
        while (segment < points.length - 2 && (distances[segment + 1] ?? total) < distance) segment++;
        const from = points[segment] ?? head;
        const to = points[segment + 1] ?? from;
        const before = points[segment - 1] ?? from;
        const after = points[segment + 2] ?? to;
        const segmentStart = distances[segment] ?? 0;
        const length = (distances[segment + 1] ?? total) - segmentStart;
        const amount = length === 0 ? 0 : Math.min((distance - segmentStart) / length, 1);
        previousCenter.copy(center);
        spline(center, 'center', before, from, to, after, amount);
        spline(axis, 'axis', before, from, to, after, amount).setLength(halfWidth);
        const age = time - (from.time + (to.time - from.time) * amount);
        const speed = Math.max((center.distanceTo(previousCenter) * rows) / duration, minimumBlurSpeed);
        const white = age < whiteDuration ? (1 - age / whiteDuration) * ((minimumBlurSpeed / speed) * 0.8 + 0.2) : 0;
        const v = Math.min(age / duration, 0.995);
        for (const u of [0, 1]) {
          const side = 1 - u * 2;
          const vertex = row * 2 + u;
          position.setXYZ(vertex, center.x + axis.x * side, center.y + axis.y * side, center.z + axis.z * side);
          uv.setXY(vertex, u, v);
          color.setXYZW(
            vertex,
            tint.x + (1 - tint.x) * white,
            tint.y + (1 - tint.y) * white,
            tint.z + (1 - tint.z) * white,
            tint.w + (1 - tint.w) * white,
          );
        }
      }
      position.needsUpdate = uv.needsUpdate = color.needsUpdate = true;
      geometry.setDrawRange(0, (rows - 1) * 6);
    },
  };
}

function spline(
  target: Vector3,
  key: 'center' | 'axis',
  before: TrailSample,
  from: TrailSample,
  to: TrailSample,
  after: TrailSample,
  t: number,
) {
  return target
    .set(0, 0, 0)
    .addScaledVector(before[key], ((-0.5 * t + 1) * t - 0.5) * t)
    .addScaledVector(from[key], (1.5 * t - 2.5) * t * t + 1)
    .addScaledVector(to[key], ((-1.5 * t + 2) * t + 0.5) * t)
    .addScaledVector(after[key], (0.5 * t - 0.5) * t * t);
}
