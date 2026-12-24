import { Vector4, type Box3, type Matrix4 } from 'three';

export interface ScreenRegion {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const corners = Array.from({ length: 8 }, () => new Vector4());
const crossing = new Vector4();

export function resetScreenRegion(region: ScreenRegion) {
  region.minX = region.minY = Number.POSITIVE_INFINITY;
  region.maxX = region.maxY = Number.NEGATIVE_INFINITY;
}

export function fillScreenRegion(region: ScreenRegion) {
  region.minX = region.minY = 0;
  region.maxX = region.maxY = 1;
}

function includePoint(region: ScreenRegion, { x, y, w }: Vector4, reach: number) {
  region.minX = Math.min(region.minX, (x / w) * 0.5 + 0.5 - reach / w);
  region.minY = Math.min(region.minY, (y / w) * 0.5 + 0.5 - reach / w);
  region.maxX = Math.max(region.maxX, (x / w) * 0.5 + 0.5 + reach / w);
  region.maxY = Math.max(region.maxY, (y / w) * 0.5 + 0.5 + reach / w);
}

export function includeBoxInScreenRegion(region: ScreenRegion, box: Box3, clip: Matrix4, reach = 0) {
  corners.forEach((corner, index) => {
    corner
      .set(index & 1 ? box.max.x : box.min.x, index & 2 ? box.max.y : box.min.y, index & 4 ? box.max.z : box.min.z, 1)
      .applyMatrix4(clip);
  });
  for (const [index, corner] of corners.entries()) {
    const depth = corner.z + corner.w;
    if (!Number.isFinite(corner.x + corner.y + depth)) return false;
    if (depth >= 0) {
      if (corner.w <= 0) return false;
      includePoint(region, corner, reach);
    }
    for (const axis of [1, 2, 4]) {
      const neighbour = corners[index | axis];
      if (index & axis || neighbour === undefined) continue;
      const neighbourDepth = neighbour.z + neighbour.w;
      if (depth < 0 === neighbourDepth < 0) continue;
      crossing.lerpVectors(corner, neighbour, depth / (depth - neighbourDepth));
      if (crossing.w <= 0) return false;
      includePoint(region, crossing, reach);
    }
  }
  return true;
}
