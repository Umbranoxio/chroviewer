import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DynamicDrawUsage,
  Group,
  LineBasicMaterial,
  LineSegments,
  OneFactor,
  OneMinusSrcAlphaFactor,
  SrcAlphaFactor,
  Vector3,
  ZeroFactor,
  type Matrix4,
} from 'three';

import { MAIN_ONLY_LAYER } from '../mirror/planar-mirror';

const bigCuttableWidth = 0.8;
const bigCuttableHeight = 0.5;
const bigCuttableDepth = 1;
const chainLinkBigCuttableHeight = 0.2;
const bigCuttableTowardPlayer = 0.25;
const smallCuttableSize = 0.35;
const chainLinkSmallCuttableHeight = 0.1;
const bombCuttableRadius = 0.18;

const boxEdges = [0, 1, 1, 3, 3, 2, 2, 0, 4, 5, 5, 7, 7, 6, 6, 4, 0, 4, 1, 5, 2, 6, 3, 7];
const boxVertices = boxEdges.length;
const circleSegments = 24;
const sphereVertices = circleSegments * 2 * 3;

class LineBatch {
  readonly lines: LineSegments<BufferGeometry, LineBasicMaterial>;
  private positions = new Float32Array(0);
  private attribute = new BufferAttribute(this.positions, 3);
  private cursor = 0;

  constructor({ opacity, occludedByMeshes }: { opacity: number; occludedByMeshes: boolean }) {
    const material = new LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity,
      depthTest: occludedByMeshes,
      depthWrite: false,
    });
    material.blending = CustomBlending;
    material.blendEquation = AddEquation;
    material.blendSrc = SrcAlphaFactor;
    material.blendDst = OneMinusSrcAlphaFactor;
    material.blendSrcAlpha = ZeroFactor;
    material.blendDstAlpha = OneFactor;
    this.lines = new LineSegments(new BufferGeometry(), material);
    this.lines.frustumCulled = false;
    this.lines.layers.set(MAIN_ONLY_LAYER);
  }

  setCapacity(vertices: number) {
    this.positions = new Float32Array(Math.max(vertices, 1) * 3);
    this.attribute = new BufferAttribute(this.positions, 3);
    this.attribute.setUsage(DynamicDrawUsage);
    this.lines.geometry.dispose();
    this.lines.geometry = new BufferGeometry().setAttribute('position', this.attribute);
    this.lines.geometry.setDrawRange(0, 0);
  }

  begin() {
    this.cursor = 0;
  }

  hasRoom(vertices: number) {
    return this.cursor + vertices * 3 <= this.positions.length;
  }

  write(point: Vector3) {
    this.positions[this.cursor++] = point.x;
    this.positions[this.cursor++] = point.y;
    this.positions[this.cursor++] = point.z;
  }

  end() {
    this.lines.geometry.setDrawRange(0, this.cursor / 3);
    if (this.cursor === 0) return;
    this.attribute.clearUpdateRanges();
    this.attribute.addUpdateRange(0, this.cursor);
    this.attribute.needsUpdate = true;
  }

  dispose() {
    this.lines.geometry.dispose();
    this.lines.material.dispose();
  }
}

export class NoteHitboxes {
  readonly root = new Group();

  private readonly big = new LineBatch({ opacity: 0.35, occludedByMeshes: true });
  private readonly small = new LineBatch({ opacity: 0.95, occludedByMeshes: false });
  private readonly corners = new Float32Array(24);
  private readonly point = new Vector3();

  constructor() {
    this.root.name = 'note-hitboxes';
    this.root.add(this.big.lines, this.small.lines);
    this.root.visible = false;
  }

  setCapacity(cuttables: number, bombs: number) {
    this.big.setCapacity(cuttables * boxVertices);
    this.small.setCapacity(cuttables * boxVertices + bombs * sphereVertices);
  }

  begin() {
    this.big.begin();
    this.small.begin();
  }

  pushNote(matrix: Matrix4, dot: boolean) {
    const height = dot ? bigCuttableWidth : bigCuttableHeight;
    this.pushBox(this.big, matrix, bigCuttableWidth, height, bigCuttableDepth, bigCuttableTowardPlayer);
    this.pushBox(this.small, matrix, smallCuttableSize, smallCuttableSize, smallCuttableSize, 0);
  }

  pushChainLink(matrix: Matrix4, trailLength: number) {
    this.pushBox(
      this.big,
      matrix,
      bigCuttableWidth,
      chainLinkBigCuttableHeight,
      bigCuttableDepth + trailLength,
      bigCuttableTowardPlayer + trailLength * 0.5,
    );
    this.pushBox(this.small, matrix, smallCuttableSize, chainLinkSmallCuttableHeight, smallCuttableSize, 0);
  }

  pushBomb(matrix: Matrix4) {
    if (!this.small.hasRoom(sphereVertices)) return;
    for (let axis = 0; axis < 3; axis++) {
      for (let segment = 0; segment < circleSegments; segment++) {
        this.writeCirclePoint(matrix, axis, segment);
        this.writeCirclePoint(matrix, axis, segment + 1);
      }
    }
  }

  end() {
    this.big.end();
    this.small.end();
  }

  dispose() {
    this.big.dispose();
    this.small.dispose();
  }

  private pushBox(
    batch: LineBatch,
    matrix: Matrix4,
    width: number,
    height: number,
    depth: number,
    towardPlayer: number,
  ) {
    if (!batch.hasRoom(boxVertices)) return;
    const corners = this.corners;
    for (let index = 0; index < 8; index++) {
      this.point
        .set(
          index & 1 ? width / 2 : -width / 2,
          index & 2 ? height / 2 : -height / 2,
          towardPlayer + (index & 4 ? depth / 2 : -depth / 2),
        )
        .applyMatrix4(matrix)
        .toArray(corners, index * 3);
    }
    for (const index of boxEdges) batch.write(this.point.fromArray(corners, index * 3));
  }

  private writeCirclePoint(matrix: Matrix4, axis: number, segment: number) {
    const angle = (segment / circleSegments) * Math.PI * 2;
    const a = Math.cos(angle) * bombCuttableRadius;
    const b = Math.sin(angle) * bombCuttableRadius;
    this.point.set(axis === 0 ? 0 : a, axis === 1 ? 0 : axis === 0 ? a : b, axis === 2 ? 0 : b).applyMatrix4(matrix);
    this.small.write(this.point);
  }
}
