import {
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Matrix3,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  Vector4,
  type Camera,
  type Object3D,
} from 'three';

import { countUntil } from './animation';
import type { ConvertedSaber } from './schema';

type ParticleSource = ConvertedSaber['particles'][number];
type CurveRange = NonNullable<ParticleSource['spin']>;

interface Birth {
  age: number;
  time: number;
  seed: number;
}

interface ParticleEvent {
  times: readonly number[];
  count: number | null;
}

interface Particle extends Birth {
  progress: number;
  lifetime: number;
  origin: Vector3;
  direction: Vector3;
  size: number;
  color: Vector4;
  relative: Matrix4 | undefined;
}

interface Frame {
  time: number;
  distance: number;
  matrix: Matrix4;
}

const pathSteps = 64;
const quadCorners: [number, number][] = [
  [-0.5, -0.5],
  [0.5, -0.5],
  [-0.5, 0.5],
  [0.5, 0.5],
];
const spheres = [0, 1];
const hemispheres = [2, 3];
const cones = [4, 7, 8, 9];
const coneVolumes = [8, 9];
const boxes = [5, 15, 16];
const circles = [10, 11];
const shells = [1, 3, 7, 9, 11];
const edge = 12;
const donut = 17;
const rectangle = 18;

export function createSaberParticles(
  source: ParticleSource,
  node: Object3D,
  unityRoot: Object3D,
  instanceGeometry?: BufferGeometry,
) {
  const { emitter, trail, sheet } = source;
  const isCurved = source.orbit !== null || source.radial !== null;
  const ribbonRows = isCurved ? 65 : 17;
  const paths = new Map<number, Vector3[]>();
  const drawsQuads = source.material !== null && source.mesh === null;
  const billboards = quadMesh(drawsQuads ? source.limit : 0, 1);
  const ribbons = quadMesh(trail === null ? 0 : source.limit, ribbonRows - 1);
  const instances =
    instanceGeometry === undefined
      ? []
      : Array.from({ length: Math.min(source.limit, 48) }, () => new Mesh(instanceGeometry));
  const anchor = billboards;
  const emitterRotation = new Quaternion(...emitter.rotation);
  const scale = new Vector3();
  const emitterScale = new Vector3();
  const inverse = new Matrix4();
  const worldToLocal = new Matrix3();
  const right = new Vector3();
  const up = new Vector3();
  const facing = new Vector3();
  const position = new Vector3();
  const nextPosition = new Vector3();
  const along = new Vector3();
  const corner = new Vector3();
  const drift = new Vector3();
  const orbitTurn = new Quaternion();
  const orbitAxis = new Vector3();
  const frames: Frame[] = [];
  const fallsInWorld =
    source.gravity !== 0 ||
    (source.velocity !== null && source.worldVelocity) ||
    (source.force !== null && source.worldForce);
  const recordsMotion = source.worldSpace || source.distanceRate > 0;
  let seconds = 0;
  let trailScale = 1;
  let events: readonly ParticleEvent[] = [];

  function place(target: Vector3, particle: Particle, age: number) {
    const { seed, lifetime, origin, direction } = particle;
    const progress = age / lifetime;
    if (isCurved) {
      const at = Math.min(Math.max(progress, 0), 1) * pathSteps;
      const path = particlePath(particle);
      const from = path[Math.floor(at)] ?? origin;
      target.copy(from).lerp(path[Math.ceil(at)] ?? from, at % 1);
    } else {
      const speed = between(source.speed, seed, 3) * lifetime;
      target
        .copy(origin)
        .multiply(emitterScale)
        .addScaledVector(direction, speed * sampleCurve(source.travel, progress));
    }
    if (source.noise !== null) {
      const { strength, frequency } = source.noise;
      const rate = Math.PI * 2 * Math.max(frequency, 0.05);
      strength.forEach((amount, axis) => {
        const phase = random(seed, 30 + axis) * Math.PI * 2;
        const wave = (Math.cos(phase) - Math.cos(rate * age + phase)) / rate;
        target.setComponent(axis, target.getComponent(axis) + amount * wave);
      });
    }
    drift.set(0, 0, 0);
    if (source.velocity !== null && !source.worldVelocity && !isCurved) {
      addCurves(source.velocity, 24, lifetime, seed, progress);
    }
    if (source.force !== null && !source.worldForce) addCurves(source.force, 27, lifetime * lifetime, seed, progress);
    target.add(drift).multiply(scale);
    if (particle.relative !== undefined) target.applyMatrix4(particle.relative);
    if (!fallsInWorld) return target;
    drift.set(0, (source.gravity * age * age) / 2, 0);
    if (source.velocity !== null && source.worldVelocity) addCurves(source.velocity, 24, lifetime, seed, progress);
    if (source.force !== null && source.worldForce) addCurves(source.force, 27, lifetime * lifetime, seed, progress);
    drift.z *= -1;
    return target.add(drift.applyMatrix3(worldToLocal));
  }

  function particlePath({ seed, lifetime, origin, direction }: Particle) {
    const cached = paths.get(seed);
    if (cached !== undefined) return cached;
    if (paths.size > source.limit * 2) paths.clear();
    const at = origin.clone().multiply(emitterScale);
    const path = [at.clone()];
    const speed = between(source.speed, seed, 3) * lifetime;
    const angles = [0, 0, 0];
    let travelled = 0;
    let pulled = 0;
    const drifted = new Vector3();
    for (let step = 1; step <= pathSteps; step++) {
      const progress = step / pathSteps;
      const travel = speed * sampleCurve(source.travel, progress);
      at.addScaledVector(direction, travel - travelled);
      travelled = travel;
      if (source.velocity !== null && !source.worldVelocity) {
        drift.set(0, 0, 0);
        addCurves(source.velocity, 24, lifetime, seed, progress);
        at.add(drift).sub(drifted);
        drifted.copy(drift);
      }
      if (source.radial !== null) {
        const pull = lifetime * sampleRange(source.radial[0], seed, 20, progress);
        const distance = at.length();
        if (distance > 0) at.setLength(Math.max(distance + pull - pulled, 1e-6));
        pulled = pull;
      }
      source.orbit?.forEach((curve, axis) => {
        const angle = lifetime * sampleRange(curve, seed, 21 + axis, progress);
        orbitAxis.set(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0);
        at.applyQuaternion(orbitTurn.setFromAxisAngle(orbitAxis, angle - (angles[axis] ?? 0)));
        angles[axis] = angle;
      });
      path.push(at.clone());
    }
    paths.set(seed, path);
    return path;
  }

  function addCurves(curves: readonly CurveRange[], channel: number, factor: number, seed: number, progress: number) {
    curves.forEach((curve, axis) => {
      drift.setComponent(axis, drift.getComponent(axis) + factor * sampleRange(curve, seed, channel + axis, progress));
    });
  }

  function emit(seed: number) {
    const origin = new Vector3();
    const direction = new Vector3(0, 0, 1);
    const theta = emitter.arc * random(seed, 4);
    const inner = shells.includes(emitter.type) ? 1 : 1 - emitter.thickness;
    const spread = (power: number) => (inner ** power + (1 - inner ** power) * random(seed, 5)) ** (1 / power);
    if (spheres.includes(emitter.type) || hemispheres.includes(emitter.type)) {
      randomUnit(direction, seed, 40);
      if (hemispheres.includes(emitter.type)) direction.z = Math.abs(direction.z);
      origin.copy(direction).multiplyScalar(emitter.radius * spread(3));
    } else if (cones.includes(emitter.type)) {
      const distance = spread(2);
      const tilt = emitter.angle * distance;
      direction.set(Math.cos(theta) * Math.sin(tilt), Math.sin(theta) * Math.sin(tilt), Math.cos(tilt));
      origin.set(Math.cos(theta) * distance * emitter.radius, Math.sin(theta) * distance * emitter.radius, 0);
      if (coneVolumes.includes(emitter.type)) origin.addScaledVector(direction, emitter.length * random(seed, 6));
    } else if (boxes.includes(emitter.type) || emitter.type === rectangle) {
      origin.set(random(seed, 4) - 0.5, random(seed, 5) - 0.5, emitter.type === rectangle ? 0 : random(seed, 6) - 0.5);
    } else if (circles.includes(emitter.type)) {
      direction.set(Math.cos(theta), Math.sin(theta), 0);
      origin.copy(direction).multiplyScalar(emitter.radius * spread(2));
    } else if (emitter.type === edge) {
      direction.set(0, 1, 0);
      origin.set((random(seed, 4) * 2 - 1) * emitter.radius, 0, 0);
    } else if (emitter.type === donut) {
      const around = random(seed, 6) * Math.PI * 2;
      direction.set(Math.cos(theta) * Math.cos(around), Math.sin(theta) * Math.cos(around), Math.sin(around));
      origin.set(Math.cos(theta), Math.sin(theta), 0).multiplyScalar(emitter.radius);
      origin.addScaledVector(direction, emitter.donutRadius * spread(2));
    }
    if (emitter.sphericalDirection > 0 && origin.lengthSq() > 0) {
      direction.lerp(along.copy(origin).normalize(), emitter.sphericalDirection);
    }
    if (emitter.randomDirection > 0) direction.lerp(randomUnit(along, seed, 43), emitter.randomDirection);
    origin.x = origin.x * emitter.scale[0];
    origin.y = origin.y * emitter.scale[1];
    origin.z = origin.z * emitter.scale[2];
    origin.applyQuaternion(emitterRotation);
    origin.x += emitter.position[0];
    origin.y += emitter.position[1];
    origin.z += emitter.position[2];
    return { origin, direction: direction.applyQuaternion(emitterRotation).normalize() };
  }

  function systemTime() {
    let startedAt = source.autoPlay ? 0 : null;
    for (const { times, count } of events) {
      const played = count === null ? times[countUntil(times, seconds) - 1] : undefined;
      if (!source.autoPlay && played !== undefined) startedAt = Math.max(startedAt ?? played, played);
    }
    if (startedAt === null) return null;
    return (seconds - startedAt) * source.playbackSpeed - source.delay + (source.prewarm ? source.lifetime[1] : 0);
  }

  function collectBirths() {
    const births: Birth[] = [];
    events.forEach(({ times, count }, index) => {
      if (count === null) return;
      for (let i = countUntil(times, seconds) - 1; i >= 0 && births.length < source.limit; i--) {
        const age = (seconds - (times[i] ?? 0)) * source.playbackSpeed;
        if (age > source.lifetime[1]) break;
        for (let id = 0; id < count && births.length < source.limit; id++) {
          births.push({ age, time: 0, seed: i * 509 + index * 97 + id + 0.75 });
        }
      }
    });
    const time = systemTime();
    if (time === null) return births;
    if (source.rate > 0) {
      const last = Math.floor(Math.min(time, source.loop ? time : source.duration) * source.rate);
      for (let i = last; i >= 0 && births.length < source.limit; i--) {
        const birth = i / source.rate;
        if (time - birth > source.lifetime[1]) break;
        births.push({ age: time - birth, time: birth, seed: i });
      }
    }
    const cycle = source.loop ? Math.max(0, Math.floor(time / source.duration)) : 0;
    source.bursts.forEach((burst, index) => {
      const cycles = source.loop ? Math.ceil(source.lifetime[1] / source.duration) : 0;
      for (let previous = 0; previous <= Math.min(cycles, cycle, source.limit); previous++) {
        const birth = (cycle - previous) * source.duration + burst.time;
        if (birth > time || time - birth > source.lifetime[1]) continue;
        for (let i = 0; i < burst.count && births.length < source.limit; i++) {
          births.push({ age: time - birth, time: birth, seed: (cycle - previous) * 4099 + index * 131 + i + 0.5 });
        }
      }
    });
    if (source.distanceRate > 0) {
      for (let i = frames.length - 1; i > 0 && births.length < source.limit; i--) {
        const frame = frames[i];
        const before = frames[i - 1];
        if (frame === undefined || before === undefined) break;
        const birth = time - (seconds - frame.time) * source.playbackSpeed;
        const first = Math.floor(before.distance * source.distanceRate) + 1;
        const last = Math.floor(frame.distance * source.distanceRate);
        for (let id = first; id <= last && births.length < source.limit; id++) {
          births.push({ age: time - birth, time: birth, seed: id + 0.25 });
        }
      }
    }
    return births;
  }

  function collectParticles() {
    const particles: Particle[] = [];
    for (const birth of collectBirths()) {
      const seed = birth.seed + source.node * 17;
      const lifetime = between(source.lifetime, seed, 0);
      const { age } = birth;
      if (age < 0 || age >= lifetime) continue;
      const progress = age / lifetime;
      const sample = Math.min(32, Math.floor(progress * 32));
      const lifeColor = source.colors[sample];
      const size = source.sizes[sample];
      if (lifeColor === undefined || size === undefined) continue;
      const color = pickColor(source, birth.time, seed);
      color.x *= lifeColor[0];
      color.y *= lifeColor[1];
      color.z *= lifeColor[2];
      color.w *= lifeColor[3];
      particles.push({
        time: birth.time,
        seed,
        age,
        progress,
        lifetime,
        ...emit(seed),
        size: between(size, seed, 1),
        color,
        relative: source.worldSpace ? birthFrame(age / source.playbackSpeed) : undefined,
      });
    }
    return particles;
  }

  function birthFrame(elapsed: number) {
    const target = seconds - elapsed;
    let frame = frames.at(-1);
    for (let i = frames.length - 1; i >= 0; i--) {
      const candidate = frames[i];
      if (candidate === undefined || candidate.time < target) break;
      frame = candidate;
    }
    return frame === undefined ? undefined : new Matrix4().multiplyMatrices(inverse, frame.matrix);
  }

  function recordFrame(matrix: Matrix4) {
    const last = frames.at(-1);
    if (last !== undefined && (seconds < last.time || seconds - last.time > 0.5)) frames.length = 0;
    const previous = frames.at(-1);
    if (previous?.time === seconds) return;
    position.setFromMatrixPosition(matrix);
    const moved = previous === undefined ? 0 : position.distanceTo(nextPosition.setFromMatrixPosition(previous.matrix));
    frames.push({ time: seconds, distance: (previous?.distance ?? 0) + moved, matrix: matrix.clone() });
    const oldest = seconds - Math.min(source.lifetime[1] / source.playbackSpeed, 30);
    while (frames[1] !== undefined && frames[1].time < oldest) frames.shift();
  }

  function prepare(matrix: Matrix4) {
    if (recordsMotion) recordFrame(matrix);
    inverse.copy(matrix).invert();
    worldToLocal.setFromMatrix4(inverse);
  }

  function faceCamera(camera: Camera) {
    facing.setFromMatrixColumn(camera.matrixWorld, 2).transformDirection(inverse);
    if (source.alignment === 2) {
      right.set(1, 0, 0);
      up.set(0, 1, 0);
    } else if (source.alignment === 1) {
      right.set(1, 0, 0).transformDirection(inverse);
      up.set(0, 1, 0).transformDirection(inverse);
    } else {
      right.setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(inverse);
      up.setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(inverse);
    }
    if (source.mode === 2) {
      right.set(1, 0, 0).transformDirection(inverse);
      up.set(0, 0, -1).transformDirection(inverse);
    } else if (source.mode === 3) {
      up.set(0, 1, 0).transformDirection(inverse);
      right.crossVectors(up, facing).normalize();
    }
  }

  function onChange(mesh: Mesh, draw: (camera: Camera) => void) {
    let drawnSeconds = Number.NaN;
    const drawnCamera = new Matrix4();
    const drawnMesh = new Matrix4();
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      if (drawnSeconds === seconds && drawnCamera.equals(camera.matrixWorld) && drawnMesh.equals(mesh.matrixWorld))
        return;
      drawnSeconds = seconds;
      drawnCamera.copy(camera.matrixWorld);
      drawnMesh.copy(mesh.matrixWorld);
      prepare(mesh.matrixWorld);
      faceCamera(camera);
      draw(camera);
    };
  }

  onChange(billboards, () => {
    const { position: positions, color: colors, uv: uvs } = billboards.geometry.attributes;
    let vertex = 0;
    for (const particle of collectParticles()) {
      const { seed, age, progress, lifetime, size, color } = particle;
      const width = between(source.size, seed, 2) * size * scale.x;
      let height = between(source.sizeY, seed, 2) * size * scale.y;
      let rotation = between(source.rotation, seed, 7);
      if (source.spin !== null) rotation += lifetime * sampleRange(source.spin, seed, 8, progress);
      place(position, particle, age);
      if (source.mode === 1) {
        place(nextPosition, particle, Math.max(age - 0.01, 0));
        along.copy(position).sub(nextPosition);
        const speed = along.length() * 100;
        if (speed > 0) up.copy(along).normalize();
        right.crossVectors(up, facing).normalize();
        height = height * source.lengthScale + speed * source.velocityScale;
        rotation = 0;
      }
      const tile = sheet === null ? undefined : spriteTile(sheet, seed, progress);
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      for (const [cornerX, cornerY] of quadCorners) {
        const x = cornerX * width;
        const y = cornerY * height;
        corner
          .copy(position)
          .addScaledVector(right, x * cos - y * sin)
          .addScaledVector(up, x * sin + y * cos);
        positions?.setXYZ(vertex, corner.x, corner.y, corner.z);
        colors?.setXYZW(vertex, color.x, color.y, color.z, color.w);
        if (tile !== undefined) {
          uvs?.setXY(vertex, (tile.x + cornerX + 0.5) * tile.width, (tile.y + cornerY + 0.5) * tile.height);
        }
        vertex++;
      }
    }
    finish(billboards, vertex / 4, vertex, sheet !== null);
  });

  const rows = Array.from({ length: trail === null ? 0 : ribbonRows }, () => new Vector3());
  const rowWidths = rows.map((_row, row) =>
    trail === null ? 0 : sampleCurve(trail.widths, row / (ribbonRows - 1)) / 2,
  );
  const ribbonPositions = ribbons.geometry.getAttribute('position').array;
  const ribbonColors = ribbons.geometry.getAttribute('color').array;
  ribbons.userData.mirrorExcluded = true;
  onChange(ribbons, () => {
    if (trail === null) return;
    let vertex = 0;
    for (const particle of collectParticles()) {
      const { seed, age, progress, lifetime, size, color } = particle;
      if (random(seed, 9) > trail.ratio) continue;
      const lifeColor = trail.lifeColors[Math.min(16, Math.floor(progress * 16))];
      if (lifeColor === undefined) continue;
      const length = Math.min(age, between(trail.lifetime, seed, 10) * lifetime);
      const baseWidth = trailScale * (trail.sizeAffectsWidth ? between(source.size, seed, 2) * size : 1);
      const { x, y, z, w } = trail.inheritColor ? color : white;
      rows.forEach((point, row) => place(point, particle, age - (length * row) / (ribbonRows - 1)));
      rows.forEach((point, row) => {
        const rowColor = trail.colors[Math.round((row / (ribbonRows - 1)) * 16)];
        if (rowColor === undefined) return;
        along.copy(rows[Math.max(row - 1, 0)] ?? point).sub(rows[Math.min(row + 1, ribbonRows - 1)] ?? point);
        right
          .crossVectors(along, facing)
          .normalize()
          .multiplyScalar(baseWidth * (rowWidths[row] ?? 0));
        corner
          .copy(point)
          .sub(right)
          .toArray(ribbonPositions, vertex * 3);
        corner
          .copy(point)
          .add(right)
          .toArray(ribbonPositions, vertex * 3 + 3);
        for (let at = vertex * 4; at < vertex * 4 + 8; at += 4) {
          ribbonColors[at] = x * lifeColor[0] * rowColor[0];
          ribbonColors[at + 1] = y * lifeColor[1] * rowColor[1];
          ribbonColors[at + 2] = z * lifeColor[2] * rowColor[2];
          ribbonColors[at + 3] = w * lifeColor[3] * rowColor[3];
        }
        vertex += 2;
      });
    }
    finish(ribbons, (vertex / (ribbonRows * 2)) * (ribbonRows - 1), vertex, false);
  });

  function updateInstances(visible: boolean) {
    if (instances.length === 0) return;
    anchor.updateWorldMatrix(true, false);
    prepare(anchor.matrixWorld);
    const particles = visible ? collectParticles() : [];
    instances.forEach((mesh, index) => {
      const particle = particles[index];
      mesh.visible = particle !== undefined;
      if (particle === undefined) return;
      const { seed, age, progress, lifetime, size } = particle;
      const spin = source.spin === null ? 0 : lifetime * sampleRange(source.spin, seed, 8, progress);
      place(mesh.position, particle, age).applyQuaternion(anchor.quaternion).add(anchor.position);
      orbitTurn.setFromAxisAngle(orbitAxis.set(0, 0, 1), between(source.rotation, seed, 7) + spin);
      mesh.quaternion.copy(anchor.quaternion).multiply(orbitTurn);
      mesh.scale.copy(scale).multiplyScalar(between(source.size, seed, 2) * size);
    });
  }

  return {
    billboards,
    ribbons,
    instances,
    setEvents(next: readonly ParticleEvent[]) {
      events = next;
    },
    update(time: number) {
      seconds = time;
      scale.copy(node.scale);
      const rotation = node.quaternion.clone();
      let visible = node.visible;
      for (let parent = node.parent; parent !== null && parent !== unityRoot; parent = parent.parent) {
        rotation.premultiply(parent.quaternion);
        visible &&= parent.visible;
        if (source.scaling === 0) scale.multiply(parent.scale);
      }
      emitterScale.set(1, 1, 1);
      if (source.scaling === 2) {
        emitterScale.copy(scale);
        scale.set(1, 1, 1);
      }
      trailScale = Math.cbrt(Math.abs(scale.x * scale.y * scale.z));
      const origin = unityRoot.worldToLocal(node.getWorldPosition(position));
      for (const mesh of [billboards, ribbons]) {
        mesh.visible = visible;
        mesh.position.copy(origin);
        mesh.quaternion.copy(rotation);
      }
      if (anchor.parent === null && instances.length > 0) unityRoot.add(anchor);
      updateInstances(visible);
    },
  };
}

const white = new Vector4(1, 1, 1, 1);

function random(seed: number, channel: number) {
  const value = Math.sin(seed * 12.9898 + channel * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function between(range: readonly [number, number], seed: number, channel: number) {
  return range[0] + (range[1] - range[0]) * random(seed, channel);
}

function sampleCurve(curve: readonly number[], progress: number) {
  const at = Math.min(Math.max(progress, 0), 1) * (curve.length - 1);
  const from = curve[Math.floor(at)] ?? 0;
  return from + ((curve[Math.ceil(at)] ?? from) - from) * (at % 1);
}

function sampleRange(range: CurveRange, seed: number, channel: number, progress: number) {
  const low = sampleCurve(range[0], progress);
  return low + (sampleCurve(range[1], progress) - low) * random(seed, channel);
}

function randomUnit(target: Vector3, seed: number, channel: number) {
  const z = random(seed, channel) * 2 - 1;
  const angle = random(seed, channel + 1) * Math.PI * 2;
  const radius = Math.sqrt(1 - z * z);
  return target.set(Math.cos(angle) * radius, Math.sin(angle) * radius, z);
}

function pickColor(source: ParticleSource, birth: number, seed: number) {
  const amount = source.startColorOverTime ? (birth % source.duration) / source.duration : random(seed, 11);
  const at = Math.max(amount, 0) * (source.startColors.length - 1);
  const from = source.startColors[Math.floor(at)] ?? [1, 1, 1, 1];
  const to = source.startColors[Math.ceil(at)] ?? from;
  return new Vector4(...from).lerp(new Vector4(...to), at % 1);
}

function spriteTile(sheet: NonNullable<ParticleSource['sheet']>, seed: number, progress: number) {
  const [columns, rows] = sheet.tiles;
  const count = sheet.row === null ? columns * rows : columns;
  const range = sheet.frames[Math.min(32, Math.floor(progress * 32))] ?? [0, 0];
  const frame = Math.floor(((between(range, seed, 12) * sheet.cycles + between(sheet.start, seed, 13)) % 1) * count);
  const fixedRow = sheet.row === -1 ? Math.floor(random(seed, 14) * rows) : sheet.row;
  const row = fixedRow ?? Math.floor(frame / columns);
  return { x: frame % columns, y: rows - 1 - row, width: 1 / columns, height: 1 / rows };
}

function quadMesh(strips: number, quads: number) {
  const rows = quads + 1;
  const count = strips * rows * 2;
  const geometry = new BufferGeometry();
  const position = new Float32BufferAttribute(new Float32Array(count * 3), 3);
  const color = new Float32BufferAttribute(new Float32Array(count * 4), 4);
  const uv = new Float32BufferAttribute(new Float32Array(count * 2), 2);
  const indices: number[] = [];
  for (let strip = 0; strip < strips; strip++) {
    for (let row = 0; row < rows; row++) {
      const vertex = (strip * rows + row) * 2;
      const along = row / quads;
      uv.setXY(vertex, quads === 1 ? 0 : along, quads === 1 ? along : 0);
      uv.setXY(vertex + 1, quads === 1 ? 1 : along, quads === 1 ? along : 1);
      if (row < quads) indices.push(vertex, vertex + 1, vertex + 2, vertex + 2, vertex + 1, vertex + 3);
    }
  }
  geometry.setAttribute('position', position);
  geometry.setAttribute('in_POSITION0', position);
  geometry.setAttribute('color', color);
  geometry.setAttribute('in_COLOR0', color);
  geometry.setAttribute('uv', uv);
  geometry.setAttribute('in_TEXCOORD0', uv);
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  const mesh = new Mesh(geometry);
  mesh.frustumCulled = false;
  return mesh;
}

function finish(mesh: Mesh, quads: number, vertices: number, updatesUv: boolean) {
  const { position, color, uv } = mesh.geometry.attributes;
  for (const attribute of [position, color, updatesUv ? uv : undefined]) {
    if (!(attribute instanceof BufferAttribute) || vertices === 0) continue;
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, vertices * attribute.itemSize);
    attribute.needsUpdate = true;
  }
  mesh.geometry.setDrawRange(0, quads * 6);
}
