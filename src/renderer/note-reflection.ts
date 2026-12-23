import {
  Camera,
  CubeTexture,
  DataTexture,
  FloatType,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  RGBAFormat,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
} from 'three';

import { fullscreenTriangleGeometry } from './environment/environment-geometry';
import { DETAILED_NOTE_REFLECTION_LOBES, NOTE_REFLECTION_LOBES } from './note-reflection-lobes';
import type { NoteReflectionQuality } from './quality';
import { NOTE_REFLECTION_FRAG, NOTE_REFLECTION_VERT } from './shaders/note-reflection-shaders';

const LOBE_STRIDE = 6;
const REFLECTIONS = {
  low: { size: 64, lobes: NOTE_REFLECTION_LOBES },
  medium: { size: 128, lobes: NOTE_REFLECTION_LOBES },
  high: { size: 512, lobes: DETAILED_NOTE_REFLECTION_LOBES },
};
const FACES = [
  new Matrix3(0, 0, 1, 0, -1, 0, -1, 0, 0),
  new Matrix3(0, 0, -1, 0, -1, 0, 1, 0, 0),
  new Matrix3(1, 0, 0, 0, 0, 1, 0, 1, 0),
  new Matrix3(1, 0, 0, 0, 0, -1, 0, -1, 0),
  new Matrix3(1, 0, 0, 0, -1, 0, 0, 0, 1),
  new Matrix3(-1, 0, 0, 0, -1, 0, 0, 0, -1),
];

export class NoteReflection {
  private readonly target: WebGLCubeRenderTarget;
  private readonly mipVariances: readonly number[];
  private readonly lobes: DataTexture;
  private readonly camera = new Camera();
  private readonly face = { value: new Matrix3() };
  private readonly variance = { value: 0 };
  private readonly mesh: Mesh<ReturnType<typeof fullscreenTriangleGeometry>, ShaderMaterial>;
  private stale = true;

  constructor(quality: NoteReflectionQuality) {
    const { size, lobes } = REFLECTIONS[quality];
    this.mipVariances = lobes.mipVariances;
    this.lobes = lobeTexture(lobes.values);
    this.target = new WebGLCubeRenderTarget(size, {
      colorSpace: SRGBColorSpace,
      depthBuffer: false,
      minFilter: LinearMipmapLinearFilter,
    });
    this.target.texture.name = 'NoteReflection';
    this.target.texture.mipmaps = lobes.mipVariances.map(() => new CubeTexture());
    this.mesh = new Mesh(
      fullscreenTriangleGeometry(),
      new ShaderMaterial({
        vertexShader: NOTE_REFLECTION_VERT,
        fragmentShader: NOTE_REFLECTION_FRAG,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          _Lobes: { value: this.lobes },
          _Ambient: { value: lobes.ambient },
          _Face: this.face,
          _Variance: this.variance,
        },
      }),
    );
    this.mesh.frustumCulled = false;
  }

  get texture() {
    return this.target.texture;
  }

  invalidate() {
    this.stale = true;
  }

  render(renderer: WebGLRenderer) {
    if (!this.stale) return;
    this.stale = false;
    const previousTarget = renderer.getRenderTarget();
    for (const [level, variance] of this.mipVariances.entries()) {
      const size = this.target.width >> level;
      this.target.viewport.set(0, 0, size, size);
      this.variance.value = variance;
      for (const [index, face] of FACES.entries()) {
        this.face.value.copy(face);
        renderer.setRenderTarget(this.target, index, level);
        renderer.render(this.mesh, this.camera);
      }
    }
    renderer.setRenderTarget(previousTarget);
  }

  dispose() {
    this.target.dispose();
    this.lobes.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

function lobeTexture(values: Float64Array) {
  const count = values.length / LOBE_STRIDE;
  const texels = Array.from({ length: count }, (_, index) => {
    const [longitude = 0, latitude = 0, roll = 0, varianceX = 0, varianceY = 0, weight = 0] = values.subarray(
      index * LOBE_STRIDE,
      (index + 1) * LOBE_STRIDE,
    );
    const center = new Vector3(
      Math.cos(latitude) * Math.cos(longitude),
      Math.sin(latitude),
      Math.cos(latitude) * Math.sin(longitude),
    );
    const axisX = new Vector3(-Math.sin(longitude), 0, Math.cos(longitude)).applyAxisAngle(center, -roll);
    const axisY = new Vector3().crossVectors(center, axisX);
    return [...center, weight, ...axisX, varianceX, ...axisY, varianceY];
  });
  const texture = new DataTexture(new Float32Array(texels.flat()), 3, count, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  return texture;
}
