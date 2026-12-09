import type { ReplayNoteEvent, ReplayQuaternion, ReplayVector3 } from './types';

const sliceHalfLength = 0.35;
const limitHalfLength = 0.6;
const anyCutDirection = 8;
const arrowAngle = -90;
const sameCutTime = 1e-4;
const degToRad = Math.PI / 180;

export type Segment = [ReplayVector3, ReplayVector3];

export interface CutSlice {
  time: number;
  slice: Segment;
  limit: Segment | null;
}

export function closestCut(notes: readonly ReplayNoteEvent[], time: number) {
  let closest: ReplayNoteEvent | undefined;
  for (const note of notes) {
    if (note.eventType !== 1 && note.eventType !== 2) continue;
    if (closest === undefined) {
      closest = note;
      continue;
    }
    const nearer = Math.abs(note.time - time) - Math.abs(closest.time - time);
    const steeperChordCut =
      Math.abs(nearer) <= sameCutTime && Math.abs(note.cutDirectionDeviation) > Math.abs(closest.cutDirectionDeviation);
    if (nearer < -sameCutTime || steeperChordCut) closest = note;
  }
  return closest;
}

export function cutAngleTolerance(modifiers: readonly string[]) {
  return modifiers.includes('SA') ? 40 : 60;
}

export function cutSlice(note: ReplayNoteEvent, tolerance: number): CutSlice | null {
  const rotation = note.noteRotation;
  if (rotation === undefined) return null;
  const limitAngle = arrowAngle + (note.cutDirectionDeviation < 0 ? -tolerance : tolerance);
  return {
    time: note.time,
    slice: segment(note.cutPoint, rotation, arrowAngle + note.cutDirectionDeviation, sliceHalfLength),
    limit:
      note.noteId.cutDirection === anyCutDirection
        ? null
        : segment(note.cutPoint, rotation, limitAngle, limitHalfLength),
  };
}

function segment(center: ReplayVector3, rotation: ReplayQuaternion, angleDeg: number, halfLength: number): Segment {
  const direction = rotate(rotation, {
    x: Math.cos(angleDeg * degToRad) * halfLength,
    y: Math.sin(angleDeg * degToRad) * halfLength,
    z: 0,
  });
  return [
    { x: center.x - direction.x, y: center.y - direction.y, z: center.z - direction.z },
    { x: center.x + direction.x, y: center.y + direction.y, z: center.z + direction.z },
  ];
}

function rotate({ x, y, z, w }: ReplayQuaternion, vector: ReplayVector3): ReplayVector3 {
  const tx = 2 * (y * vector.z - z * vector.y);
  const ty = 2 * (z * vector.x - x * vector.z);
  const tz = 2 * (x * vector.y - y * vector.x);
  return {
    x: vector.x + w * tx + (y * tz - z * ty),
    y: vector.y + w * ty + (z * tx - x * tz),
    z: vector.z + w * tz + (x * ty - y * tx),
  };
}
