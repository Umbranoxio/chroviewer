import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  CubeTexture,
  Matrix3,
  Vector2,
  CustomBlending,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  LessEqualDepth,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NoBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RawShaderMaterial,
  RGBAFormat,
  SrcAlphaFactor,
  Texture,
  Vector3,
  Vector4,
  ZeroFactor,
  DstAlphaFactor,
  DstColorFactor,
  OneMinusDstAlphaFactor,
  OneMinusDstColorFactor,
  OneMinusSrcColorFactor,
  SrcColorFactor,
  GLSL3,
  type BlendingDstFactor,
  type IUniform,
  type Material,
  type Object3D,
} from 'three';

import type { Rgb } from '../../core/colors';
import { additive, linearColor } from '../materials/shared';
import { unityStencilFunc, unityStencilOp } from '../materials/unity-stencil';
import { createSaberAnimation, type SaberEvents } from './animation';
import { createSaberParticles } from './particles';
import type { ConvertedSaber } from './schema';
import type { ScreenGrab } from './screen-grab';
import { createSaberTextures } from './textures';
import { createCustomTrail, type CustomTrailStyle } from './trail';

const blendFactors: BlendingDstFactor[] = [
  ZeroFactor,
  OneFactor,
  DstColorFactor,
  SrcColorFactor,
  OneMinusDstColorFactor,
  SrcAlphaFactor,
  OneMinusSrcColorFactor,
  DstAlphaFactor,
  OneMinusDstAlphaFactor,
  OneFactor,
  OneMinusSrcAlphaFactor,
];
const renderOrder = ({ queue }: ConvertedSaber['materials'][number]) => (queue - (queue > 2500 ? 3000 : 2000)) / 10_000;
const defaultAttributes: [string, number[]][] = [
  ['in_COLOR0', [1, 1, 1, 1]],
  ['in_NORMAL0', [0, 1, 0]],
  ['in_TEXCOORD0', [0, 0]],
  ['in_TEXCOORD1', [0, 0]],
  ['in_TANGENT0', [1, 0, 0, 1]],
];
const reflection = new Matrix4().makeScale(1, 1, -1);
const flipY = new Matrix4().makeScale(1, -1, 1);
const attributes: { key: keyof ConvertedSaber['meshes'][number]['attributes']; semantic: string; size: number }[] = [
  { key: 'position', semantic: 'in_POSITION0', size: 3 },
  { key: 'normal', semantic: 'in_NORMAL0', size: 3 },
  { key: 'color', semantic: 'in_COLOR0', size: 4 },
  { key: 'uv', semantic: 'in_TEXCOORD0', size: 2 },
  { key: 'uv1', semantic: 'in_TEXCOORD1', size: 2 },
  { key: 'tangent', semantic: 'in_TANGENT0', size: 4 },
];

interface CustomSaberOptions {
  screenGrab?: ScreenGrab;
  trailStyle?: CustomTrailStyle;
}

export function createCustomSaber(
  asset: ConvertedSaber,
  side: 0 | 1,
  { screenGrab, trailStyle }: CustomSaberOptions = {},
) {
  const root = new Group();
  const unityRoot = new Group();
  unityRoot.scale.z = -1;
  root.add(unityRoot);
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const textures: Texture[] = [];
  const recolor: ((color: Rgb) => void)[] = [];
  const time = new Vector4();
  const sinTime = new Vector4();
  const cosTime = new Vector4();
  const defaults = {
    white: new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat),
    clear: new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat),
    black: new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, RGBAFormat),
    gray: new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, RGBAFormat),
    bump: new DataTexture(new Uint8Array([128, 128, 255, 128]), 1, 1, RGBAFormat),
  };
  for (const texture of Object.values(defaults)) {
    texture.needsUpdate = true;
    textures.push(texture);
  }
  const neutralCube = new CubeTexture(Array.from({ length: 6 }, () => defaults.gray));
  neutralCube.needsUpdate = true;
  textures.push(neutralCube);
  const media = createSaberTextures(asset.textures);
  const images = media.textures;
  const nodesByIndex = new Map<number, Object3D>();
  const materialsByNode = new Map<number, RawShaderMaterial[]>();
  let grabsScreen = false;

  function createMaterial(source: ConvertedSaber['materials'][number], isEffect = false) {
    const program = source.program === null ? undefined : asset.programs[source.program];
    const color = source.vectors._Color ?? [1, 1, 1, 1];
    if (program === undefined) {
      const material = new MeshBasicMaterial({
        color: new Color(color[0], color[1], color[2]),
        side: DoubleSide,
        ...(isEffect
          ? { ...additive, blendSrc: SrcAlphaFactor, depthWrite: false, vertexColors: true }
          : { blending: NoBlending, opacity: 0 }),
      });
      const mainTexture = source.textures._MainTex;
      if (mainTexture?.image !== null && mainTexture?.image !== undefined)
        material.map = images[mainTexture.image] ?? null;
      if (source.customColor) recolor.push((rgb) => material.color.copy(linearColor(rgb)));
      materials.push(material);
      return material;
    }
    const uniforms: { [name: string]: IUniform } = {};
    const samplers = new Map<string, Texture>();
    const grabUniforms: IUniform[] = [];
    const texelSizes: { sampler: string; value: Vector4 }[] = [];
    let usesCamera = false;
    const model = new Matrix4();
    const inverseModel = new Matrix4();
    const vp = new Matrix4();
    const view = new Matrix4();
    const inverseView = new Matrix4();
    const mvp = new Matrix4();
    const cameraPosition = new Vector3();
    const projectionParams = new Vector4();
    const screenParams = new Vector4();
    const screenSize = new Vector2();
    const worldParams = new Vector4(0, 0, 0, 1);
    const dynamic = new Map<string, IUniform>(
      Object.entries({
        unity_ObjectToWorld: { value: model },
        unity_WorldToObject: { value: inverseModel },
        unity_MatrixVP: { value: vp },
        unity_MatrixV: { value: view },
        unity_MatrixInvV: { value: inverseView },
        glstate_matrix_mvp: { value: mvp },
        _WorldSpaceCameraPos: { value: cameraPosition },
        _Time: { value: time },
        _SinTime: { value: sinTime },
        _CosTime: { value: cosTime },
        _ProjectionParams: { value: projectionParams },
        _ScreenParams: { value: screenParams },
        unity_WorldTransformParams: { value: worldParams },
        unity_SpecCube0_HDR: { value: new Vector4(1, 1, 0, 0) },
        unity_SpecCube1_HDR: { value: new Vector4(1, 1, 0, 0) },
        _WorldSpaceLightPos0: { value: new Vector4(0.3, 0.8, 0.5, 0) },
      }),
    );
    for (const match of `${program.vertex}\n${program.fragment}`.matchAll(
      /uniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)(?:\[(\d+)\])?\s*;/g,
    )) {
      const [, type = '', name = '', count] = match;
      const builtin = dynamic.get(name);
      if (builtin !== undefined) {
        uniforms[name] = builtin;
        continue;
      }
      if (count !== undefined) {
        uniforms[name] = {
          value: new Float32Array(
            Number(count) * (type.startsWith('mat') ? 16 : type.startsWith('vec') ? Number(type.at(-1)) : 1),
          ),
        };
        continue;
      }
      if (type === 'sampler2D' || type === 'samplerCube') {
        const sampler = name.replace(/TEX_with_SMP.*$/, '');
        const texture = source.textures[sampler];
        usesCamera ||= texture?.image !== undefined && texture.image !== null && media.isRendered(texture.image);
        const fallback =
          type === 'samplerCube'
            ? neutralCube
            : source.grab.includes(sampler)
              ? defaults.clear
              : defaults[texture?.fallback ?? 'white'];
        const value =
          texture?.image === null || texture?.image === undefined ? fallback : (images[texture.image] ?? fallback);
        uniforms[name] = { value };
        samplers.set(sampler, value);
        if (source.grab.includes(sampler)) grabUniforms.push(uniforms[name]);
      } else if (type.startsWith('mat')) {
        uniforms[name] = { value: type === 'mat3' || type === 'mat3x3' ? new Matrix3() : new Matrix4() };
      } else if (type.startsWith('vec')) {
        const texture = name.endsWith('_ST') ? source.textures[name.slice(0, -3)] : undefined;
        const values =
          source.vectors[name] ??
          (texture ? [...texture.scale, ...texture.offset] : name.endsWith('_ST') ? [1, 1, 0, 0] : [0, 0, 0, 0]);
        const value = new Vector4(...values);
        uniforms[name] = { value };
        if (name.endsWith('_TexelSize')) {
          const sampler = name.slice(0, -'_TexelSize'.length);
          if (screenGrab !== undefined && source.grab.includes(sampler)) uniforms[name].value = screenGrab.texelSize;
          else texelSizes.push({ sampler, value });
        }
        if (source.customColor && name === '_Color')
          recolor.push((rgb) => {
            const { r, g, b } = linearColor(rgb);
            value.set(r, g, b, 1);
          });
      } else {
        uniforms[name] = { value: source.floats[name] ?? 0 };
      }
    }
    const { state } = source;
    const writesAlpha = state.colorMask % 2 === 1;
    const grabs = source.grab.some((name) => new RegExp(`\\b${name}(?:TEX_with_SMP|\\s*;)`).test(program.fragment));
    grabsScreen ||= grabs;
    const replaces = state.src === 1 && state.dst === 0 && writesAlpha;
    const blended = grabs || !replaces;
    const material = new RawShaderMaterial({
      name: source.name,
      glslVersion: GLSL3,
      vertexShader: `${program.vertex.replace('void main()', 'void saberMain()')}
void main() { saberMain(); gl_Position.y = -gl_Position.y; }`,
      fragmentShader: `${program.fragment.replace('void main()', 'void saberMain()')}
void main() { saberMain(); SV_Target0 = clamp(SV_Target0, 0.0, 1.0); }`,
      uniforms,
      side: state.cull === 0 ? DoubleSide : state.cull === 1 ? BackSide : FrontSide,
      depthWrite: state.zWrite !== 0 && !grabs,
      depthTest: source.state.zTest !== 0 && source.state.zTest !== 8,
      depthFunc: LessEqualDepth,
      transparent: blended || source.queue > 2500,
      blending: blended ? CustomBlending : NoBlending,
      blendSrc: blendFactors[state.src] ?? OneFactor,
      blendDst: grabs ? OneFactor : (blendFactors[state.dst] ?? ZeroFactor),
      blendSrcAlpha: writesAlpha ? (blendFactors[state.srcAlpha] ?? OneFactor) : ZeroFactor,
      blendDstAlpha: writesAlpha && !grabs ? (blendFactors[state.dstAlpha] ?? ZeroFactor) : OneFactor,
      stencilWrite: state.stencilComp !== 8 || state.stencilPass !== 0,
      stencilRef: state.stencilRef,
      stencilFunc: unityStencilFunc(state.stencilComp),
      stencilFuncMask: state.stencilRead,
      stencilWriteMask: state.stencilWrite,
      stencilZPass: unityStencilOp(state.stencilPass),
      stencilFail: unityStencilOp(state.stencilFail),
      stencilZFail: unityStencilOp(state.stencilZFail),
    });
    material.onBeforeRender = (renderer, _scene, camera, _geometry, object) => {
      if (usesCamera) media.renderCameras(renderer, nodesByIndex, topObject);
      if (grabs) {
        const screen = screenGrab?.sample(renderer) ?? null;
        for (const uniform of grabUniforms) uniform.value = screen ?? defaults.clear;
        material.blending = screen !== null && replaces ? NoBlending : CustomBlending;
        material.blendDst = screen === null ? OneFactor : (blendFactors[state.dst] ?? ZeroFactor);
        material.blendDstAlpha =
          screen !== null && writesAlpha ? (blendFactors[state.dstAlpha] ?? ZeroFactor) : OneFactor;
        material.depthWrite = screen !== null && state.zWrite !== 0;
      }
      for (const { sampler, value } of texelSizes) {
        const { width = 0, height = 0 } = samplers.get(sampler) ?? {};
        if (width > 0 && height > 0) value.set(1 / width, 1 / height, width, height);
      }
      renderer.getDrawingBufferSize(screenSize);
      screenParams.set(screenSize.x, screenSize.y, 1 + 1 / screenSize.x, 1 + 1 / screenSize.y);
      const near = camera.projectionMatrix.elements[14] / (camera.projectionMatrix.elements[10] - 1);
      const far = camera.projectionMatrix.elements[14] / (camera.projectionMatrix.elements[10] + 1);
      projectionParams.set(-1, near, far, 1 / far);
      worldParams.w = object.matrixWorld.determinant() < 0 ? -1 : 1;
      model.multiplyMatrices(reflection, object.matrixWorld);
      inverseModel.copy(model).invert();
      view.multiplyMatrices(camera.matrixWorldInverse, reflection);
      inverseView.multiplyMatrices(reflection, camera.matrixWorld);
      vp.multiplyMatrices(flipY, camera.projectionMatrix).multiply(view);
      mvp.multiplyMatrices(vp, model);
      cameraPosition.setFromMatrixPosition(camera.matrixWorld);
      cameraPosition.z *= -1;
      material.uniformsNeedUpdate = true;
    };
    materials.push(material);
    return material;
  }

  const meshAttributes = new Map<number, Map<string, BufferAttribute>>();
  function createGeometries(index: number) {
    const source = asset.meshes[index];
    if (source === undefined) throw new Error('Invalid validated mesh reference');
    let shared = meshAttributes.get(index);
    if (shared === undefined) {
      shared = new Map();
      for (const { key, semantic, size } of attributes) {
        const values = source.attributes[key];
        if (values === undefined) continue;
        const attribute = new BufferAttribute(values, size);
        shared.set(key, attribute).set(semantic, attribute);
      }
      meshAttributes.set(index, shared);
    }
    return source.submeshes.map((indices) => {
      const geometry = new BufferGeometry();
      for (const [name, attribute] of shared) geometry.setAttribute(name, attribute);
      geometry.setIndex(new BufferAttribute(indices, 1));
      geometries.push(geometry);
      return geometry;
    });
  }

  const included = new Set<number>();
  asset.nodes.forEach((node, index) => {
    if (
      index === asset.roots[side] ||
      asset.extras.includes(index) ||
      (node.parent !== null && included.has(node.parent))
    )
      included.add(index);
  });
  const objects = asset.nodes.map((node, index) => {
    const group = new Group();
    group.name = node.name;
    group.rotation.order = 'ZXY';
    group.position.fromArray(node.position);
    group.quaternion.fromArray(node.rotation);
    group.scale.fromArray(node.scale);
    group.visible = node.visible;
    if (node.mesh !== null && included.has(index)) {
      const submeshes = createGeometries(node.mesh);
      for (let slot = 0; slot < Math.max(submeshes.length, node.materials.length); slot++) {
        const geometry = submeshes[Math.min(slot, submeshes.length - 1)];
        const materialIndex = node.materials[Math.min(slot, node.materials.length - 1)];
        const material = materialIndex === undefined ? undefined : asset.materials[materialIndex];
        if (geometry === undefined || materialIndex === undefined || material === undefined) continue;
        const repeated = slot >= submeshes.length && node.materials.indexOf(materialIndex) < slot;
        if (repeated && material.queue <= 2500) continue;
        const created = createMaterial(material);
        const mesh = new Mesh(geometry, created);
        fillAttributes(geometry, created);
        if (created instanceof RawShaderMaterial) {
          materialsByNode.set(index, [...(materialsByNode.get(index) ?? []), created]);
        }
        mesh.renderOrder = renderOrder(material);
        group.add(mesh);
      }
    }
    if (included.has(index)) nodesByIndex.set(index, group);
    return group;
  });
  asset.nodes.forEach((node, index) => {
    const child = objects[index];
    if (node.parent !== null && child) objects[node.parent]?.add(child);
  });
  const sideRoot = objects[asset.roots[side]];
  if (sideRoot) {
    sideRoot.position.set(0, 0, 0);
    sideRoot.quaternion.identity();
    unityRoot.add(sideRoot);
  }
  const stages: Group[] = [];
  for (const index of asset.extras) {
    const extra = objects[index];
    if (extra === undefined) continue;
    const stage = new Group();
    stage.scale.z = -1;
    stage.add(extra);
    stages.push(stage);
  }
  const particles = asset.particles.flatMap((particle, particleIndex) => {
    const node = objects[particle.node];
    const container = node && [unityRoot, ...stages].find((candidate) => isDescendant(node, candidate));
    if (node === undefined || container === undefined) return [];
    const system = createSaberParticles(
      particle,
      node,
      container,
      particle.mesh === null ? undefined : createGeometries(particle.mesh)[0],
    );
    const attach = (mesh: Mesh, index: number | null | undefined) => {
      const source = index === undefined || index === null ? undefined : asset.materials[index];
      if (source === undefined) return;
      const material = createMaterial(source, particle.mesh === null || mesh === system.ribbons);
      if (particle.mesh === null || mesh === system.ribbons) material.side = DoubleSide;
      mesh.material = material;
      mesh.renderOrder = renderOrder(source);
      container.add(mesh);
      fillAttributes(mesh.geometry, material);
      geometries.push(mesh.geometry);
    };
    if (particle.mesh === null) attach(system.billboards, particle.material);
    const [first, ...copies] = system.instances;
    if (first !== undefined) attach(first, particle.material);
    for (const copy of copies) {
      copy.material = first?.material ?? copy.material;
      copy.renderOrder = first?.renderOrder ?? 0;
      container.add(copy);
    }
    attach(system.ribbons, particle.trail?.material);
    return [{ system, index: particleIndex }];
  });
  const animation = createSaberAnimation(asset, side, nodesByIndex, materialsByNode);
  const trails = asset.trails[side].flatMap((trail, index) => {
    const start = objects[trail.start];
    const end = objects[trail.end];
    const source = asset.materials[trail.material];
    if (!start || !end || !source || !isDescendant(start, unityRoot) || !isDescendant(end, unityRoot)) return [];
    const material = createMaterial({ ...source, customColor: false }, true);
    const result = createCustomTrail(
      trail,
      material,
      start,
      end,
      trailStyle && { ...trailStyle, width: index === 0 ? trailStyle.width : null },
    );
    result.mesh.renderOrder = renderOrder(source);
    fillAttributes(result.mesh.geometry, material);
    geometries.push(result.mesh.geometry);
    return [result];
  });
  return {
    root,
    trails,
    grabsScreen,
    setColor(color: Rgb) {
      animation.recolor(() => {
        for (const update of recolor) update(color);
        for (const trail of trails) trail.setColor(color);
      });
    },
    setEvents(events: SaberEvents) {
      animation.setEvents(events);
      for (const { system, index } of particles) {
        system.setEvents(
          asset.events[side].flatMap((event) =>
            (event.action === 'emit' || event.action === 'play') && event.particle === index
              ? [{ times: events[event.on], count: event.action === 'emit' ? event.count : null }]
              : [],
          ),
        );
      }
    },
    update(seconds: number) {
      animation.update(seconds);
      media.update(seconds);
      for (const { system } of particles) system.update(seconds);
      time.set(seconds / 20, seconds, seconds * 2, seconds * 3);
      sinTime.set(Math.sin(seconds / 8), Math.sin(seconds / 4), Math.sin(seconds / 2), Math.sin(seconds));
      cosTime.set(Math.cos(seconds / 8), Math.cos(seconds / 4), Math.cos(seconds / 2), Math.cos(seconds));
    },
    dispose() {
      media.dispose();
      root.removeFromParent();
      for (const trail of trails) trail.mesh.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();
    },
  };
}

function fillAttributes(geometry: BufferGeometry, material: Material) {
  if (!(material instanceof RawShaderMaterial)) return;
  const { count } = geometry.getAttribute('position');
  for (const [name, value] of defaultAttributes) {
    if (geometry.hasAttribute(name) || !material.vertexShader.includes(name)) continue;
    if (name === 'in_NORMAL0' && geometry.index !== null && geometry.drawRange.count === Infinity) {
      geometry.computeVertexNormals();
      geometry.setAttribute(name, geometry.getAttribute('normal'));
      continue;
    }
    const values = Array.from({ length: count }, () => value).flat();
    geometry.setAttribute(name, new Float32BufferAttribute(values, value.length));
  }
}

function topObject(object: Object3D) {
  let top = object;
  while (top.parent !== null) top = top.parent;
  return top;
}

function isDescendant(object: Object3D, root: Object3D) {
  for (let parent: Object3D | null = object; parent !== null; parent = parent.parent) {
    if (parent === root) return true;
  }
  return false;
}
