import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConstantAlphaFactor,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  Vector4,
  type Camera,
  type Object3D,
} from 'three';
import { Text } from 'troika-three-text';

import { MAIN_ONLY_LAYER } from '../../mirror/planar-mirror';
import { glowingHudMaterial, HUD_BATCH_SIZE, plainHudMaterial } from './primitives';

type HudMesh = Text | Mesh<BufferGeometry, MeshBasicMaterial>;

const stride = 7;
const tint = new Color();
const modelView = new Matrix4();
const projection = new Matrix4();
const center = new Vector4();
const vertices = new WeakMap<object, Float32Array>();

function hudVertices(mesh: HudMesh) {
  const info = mesh instanceof Text ? mesh.textRenderInfo : null;
  const key = info ?? mesh.geometry;
  const cached = vertices.get(key);
  if (cached !== undefined) return cached;

  const { index } = mesh.geometry;
  const quads = info === null ? (index?.count ?? 0) / 6 : info.glyphAtlasIndices.length;
  const data = new Float32Array(quads * 4 * stride);
  let offset = 0;
  if (info !== null) {
    for (const [i, glyph] of info.glyphAtlasIndices.entries()) {
      const bounds = info.glyphBounds.subarray(i * 4, i * 4 + 4);
      for (let corner = 0; corner < 4; corner++) {
        data[offset] = corner % 2;
        data[offset + 1] = corner < 2 ? 1 : 0;
        data.set(bounds, offset + 2);
        data[offset + 6] = glyph;
        offset += stride;
      }
    }
  } else if (index !== null && !(mesh instanceof Text)) {
    const position = mesh.geometry.getAttribute('position');
    const panelSide = mesh.material.side === DoubleSide ? -2 : -1;
    for (let i = 0; i < index.count; i += 6) {
      for (const corner of [0, 2, 1, 4]) {
        const vertex = index.getX(i + corner);
        data[offset] = position.getX(vertex);
        data[offset + 1] = position.getY(vertex);
        data[offset + 6] = panelSide;
        offset += stride;
      }
    }
  }
  vertices.set(key, data);
  return data;
}

class HudBatch {
  readonly transforms = { value: new Float32Array(HUD_BATCH_SIZE * 16) };
  readonly colours = { value: new Float32Array(HUD_BATCH_SIZE * 4) };
  text?: Text;
}

class HudDraw {
  start = 0;
  count = 0;
  order = 0;
  materialIndex = 0;
  panel = false;
  opacity = 1;
  upload?: HudBatch;
}

function isHudMesh(object: Object3D): object is HudMesh {
  return object instanceof Text || (object instanceof Mesh && object.material instanceof MeshBasicMaterial);
}

export class HudRoot extends Mesh<BufferGeometry, ShaderMaterial[]> {
  readonly layout = new Group();
  private readonly draws: HudDraw[] = [];
  private readonly batches: HudBatch[] = [];
  private data = new InterleavedBuffer(new Float32Array(0), stride);
  private slots = new BufferAttribute(new Uint8Array(0), 1);

  constructor() {
    super(new BufferGeometry(), [plainHudMaterial, glowingHudMaterial]);
    this.frustumCulled = false;
    this.renderOrder = 1000;
    this.layers.set(MAIN_ONLY_LAYER);
  }

  override onBeforeRender(...args: Parameters<Text['onBeforeRender']>) {
    const [, , , , material, draw] = args;
    if (!(draw instanceof HudDraw) || draw.upload === undefined || !(material instanceof ShaderMaterial)) return;
    draw.upload.text?.onBeforeRender(...args);
    material.uniforms.transforms = draw.upload.transforms;
    material.uniforms.colours = draw.upload.colours;
    if (material.uniforms.uTroikaFillOpacity !== undefined) material.uniforms.uTroikaFillOpacity.value = 1;
    material.uniformsNeedUpdate = true;
  }

  private reserve(end: number) {
    if (end <= this.data.count) return;
    const capacity = Math.max(2048, end * 2);
    const data = new InterleavedBuffer(new Float32Array(capacity * stride), stride).setUsage(DynamicDrawUsage);
    const slots = new BufferAttribute(new Uint8Array(capacity), 1).setUsage(DynamicDrawUsage);
    data.array.set(this.data.array);
    slots.array.set(this.slots.array);
    this.geometry.dispose();
    this.data = data;
    this.slots = slots;
    const indices = [];
    for (let i = 0; i < capacity; i += 4) indices.push(i, i + 2, i + 1, i + 2, i + 3, i + 1);
    this.geometry.setIndex(indices);
    this.geometry.setAttribute('position', new InterleavedBufferAttribute(data, 2, 0));
    this.geometry.setAttribute('aTroikaGlyphBounds', new InterleavedBufferAttribute(data, 4, 2));
    this.geometry.setAttribute('aTroikaGlyphIndex', new InterleavedBufferAttribute(data, 1, 6));
    this.geometry.setAttribute('slot', slots);
  }

  batch(camera: Camera) {
    if (!this.visible) return;
    this.layout.updateMatrixWorld();
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const items: { mesh: HudMesh; z: number }[] = [];
    this.layout.traverseVisible((mesh) => {
      if (!isHudMesh(mesh)) return;
      if (mesh instanceof Text && !mesh.textRenderInfo?.glyphAtlasIndices.length) return;
      if (mesh.geometry.boundingSphere === null) mesh.geometry.computeBoundingSphere();
      const point = mesh.geometry.boundingSphere?.center;
      if (point === undefined) return;
      const z = center.set(point.x, point.y, point.z, 1).applyMatrix4(mesh.matrixWorld).applyMatrix4(projection).z;
      items.push({ mesh, z });
    });
    items.sort((a, b) => a.mesh.renderOrder - b.mesh.renderOrder || b.z - a.z || a.mesh.id - b.mesh.id);

    this.geometry.clearGroups();
    let used = 0;
    let batchCount = 0;
    let slot = 0;
    let batch: HudBatch | undefined;
    let draw: HudDraw | undefined;
    for (const { mesh } of items) {
      const data = hudVertices(mesh);
      const quads = Math.min(data.length / (4 * stride), mesh.geometry.drawRange.count / 6);
      if (quads === 0) continue;
      const material = mesh.material;
      const materialIndex = !Array.isArray(material) && material.blendSrcAlpha === ConstantAlphaFactor ? 1 : 0;
      const opacity = mesh instanceof Text ? mesh.fillOpacity : mesh.material.opacity;
      if (batch === undefined || slot === HUD_BATCH_SIZE || draw?.materialIndex !== materialIndex) {
        batch = this.batches[batchCount++] ??= new HudBatch();
        batch.text = undefined;
        slot = 0;
      }
      if (
        draw === undefined ||
        slot === 0 ||
        draw.opacity !== opacity ||
        draw.order !== mesh.renderOrder ||
        (draw.panel && !(mesh instanceof Text))
      ) {
        draw = this.draws[this.geometry.groups.length] ??= new HudDraw();
        draw.upload = slot === 0 ? batch : undefined;
        draw.start = used * 6;
        draw.count = 0;
        draw.order = mesh.renderOrder;
        draw.opacity = opacity;
        draw.materialIndex = materialIndex;
        draw.panel = false;
        this.geometry.groups.push(draw);
      }
      const end = used + quads;
      this.reserve(end * 4);
      const length = quads * 4 * stride;
      this.data.array.set(length === data.length ? data : data.subarray(0, length), used * 4 * stride);
      this.slots.array.fill(slot, used * 4, end * 4);
      modelView
        .multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld)
        .toArray(batch.transforms.value, slot * 16);
      if (mesh instanceof Text) {
        batch.text = mesh;
        tint.set(mesh.color).toArray(batch.colours.value, slot * 4);
      } else {
        draw.panel = true;
        mesh.material.color.toArray(batch.colours.value, slot * 4);
      }
      batch.colours.value[slot * 4 + 3] = opacity;
      draw.count += quads * 6;
      slot++;
      used = end;
    }
    this.data.needsUpdate = this.slots.needsUpdate = true;
  }

  override dispose() {
    this.geometry.dispose();
    this.layout.dispose();
    super.dispose();
  }
}
