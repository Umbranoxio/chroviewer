import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DepthStencilFormat,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  UnsignedByteType,
  UnsignedInt248Type,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Object3D,
  type WebGLRenderer,
} from 'three';

import { ScreenGrab } from '../custom-sabers/screen-grab';
import { AFTER_SCREEN_DISPLACEMENT_LAYER, FOG_LAYER, SCREEN_DISPLACEMENT_LAYER } from '../mirror/planar-mirror';
import { MULTISAMPLE_DEPTH_STENCIL_RESOLVE_OPTIONS } from '../platform';
import { blueNoiseData } from './blue-noise';
import {
  POST_BLOOM_ALPHA_WEIGHTS,
  POST_BLOOM_BASE_COLOR_BOOST,
  POST_BLOOM_BASE_COLOR_BOOST_THRESHOLD,
  POST_BLOOM_INTENSITY,
  POST_BLOOM_SCENE_SAMPLES,
  postBloomLayout,
  postBloomUpsampleWeights,
} from './math';
import {
  POST_BLOOM_COMPOSITE_FRAG,
  POST_BLOOM_DOWNSAMPLE_13_FRAG,
  POST_BLOOM_PREFILTER_13_FRAG,
  POST_BLOOM_UPSAMPLE_TENT_FRAG,
  POST_BLOOM_VERT,
} from './shaders';

function fullscreenTriangle() {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  return geometry;
}

function renderTarget(width: number, height: number, depthBuffer = false) {
  return new WebGLRenderTarget(width, height, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    wrapS: ClampToEdgeWrapping,
    wrapT: ClampToEdgeWrapping,
    depthBuffer,
    stencilBuffer: depthBuffer,
    ...MULTISAMPLE_DEPTH_STENCIL_RESOLVE_OPTIONS,
  });
}

function passMaterial(fragmentShader: string, uniforms: ShaderMaterial['uniforms']) {
  return new ShaderMaterial({
    vertexShader: POST_BLOOM_VERT,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
}

function blueNoiseTexture() {
  const size = 64;
  const texture = new DataTexture(blueNoiseData(size), size, size, RGBAFormat);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export class PostBloomPipeline {
  private readonly sceneTarget = renderTarget(1, 1, true);
  private readonly fogTarget = renderTarget(1, 1);
  private readonly screenDisplacementTarget = renderTarget(1, 1, true);
  private readonly downs = Array.from({ length: 16 }, () => renderTarget(1, 1));
  private readonly ups = Array.from({ length: 16 }, () => renderTarget(1, 1));
  private readonly noiseTexture = blueNoiseTexture();

  private readonly passScene = new Scene();
  private readonly passCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly passMesh: Mesh;
  private readonly drawingBufferSize = new Vector2();
  private readonly clearColor = new Color();
  private layout = postBloomLayout(1, 1);
  private noiseFrame = 0;
  private screenDisplacementEnabled = true;

  readonly screenGrab = new ScreenGrab();
  readonly sceneDepth = { value: new DepthTexture(1, 1, UnsignedInt248Type) };
  readonly screenDisplacementTexture = { value: this.screenDisplacementTarget.texture };

  private readonly prefilterUniforms = {
    _SourceTex: { value: this.sceneTarget.texture },
    _SourceTexelSize: { value: new Vector2() },
    _AlphaWeights: { value: POST_BLOOM_ALPHA_WEIGHTS },
  };
  private readonly downsampleUniforms = {
    _SourceTex: { value: this.sceneTarget.texture },
    _SourceTexelSize: { value: new Vector2() },
  };
  private readonly upsampleUniforms = {
    _SourceTex: { value: this.sceneTarget.texture },
    _BloomTex: { value: this.sceneTarget.texture },
    _SourceTexelSize: { value: new Vector2() },
    _SampleScale: { value: this.layout.sampleScale },
    _CombineSrc: { value: 1 },
    _CombineDst: { value: 1 },
  };
  private readonly compositeUniforms = {
    _SourceTex: { value: this.sceneTarget.texture },
    _BloomTex: { value: this.ups[0]?.texture ?? this.downs[0]?.texture },
    _BlueNoiseTex: { value: this.noiseTexture },
    _FogTex: { value: this.fogTarget.texture },
    _FogStrength: { value: 0 },
    _SourceTexelSize: { value: new Vector2(1, 1) },
    _BlueNoiseScale: { value: new Vector2(1, 1) },
    _RandomValue: { value: 0 },
    _NoiseStrength: { value: 1 },
    _BloomIntensity: { value: POST_BLOOM_INTENSITY },
    _BaseColorBoost: { value: POST_BLOOM_BASE_COLOR_BOOST },
    _BaseColorBoostThreshold: { value: POST_BLOOM_BASE_COLOR_BOOST_THRESHOLD },
    _Fade: { value: 1 },
  };

  private readonly prefilterMaterial = passMaterial(POST_BLOOM_PREFILTER_13_FRAG, this.prefilterUniforms);
  private readonly downsampleMaterial = passMaterial(POST_BLOOM_DOWNSAMPLE_13_FRAG, this.downsampleUniforms);
  private readonly upsampleMaterial = passMaterial(POST_BLOOM_UPSAMPLE_TENT_FRAG, this.upsampleUniforms);
  private readonly compositeMaterial = passMaterial(POST_BLOOM_COMPOSITE_FRAG, this.compositeUniforms);

  constructor() {
    this.sceneDepth.value.format = DepthStencilFormat;
    this.sceneTarget.depthTexture = this.sceneDepth.value;
    this.sceneTarget.samples = POST_BLOOM_SCENE_SAMPLES;
    this.sceneTarget.texture.type = UnsignedByteType;
    this.sceneTarget.texture.colorSpace = SRGBColorSpace;
    this.passMesh = new Mesh(fullscreenTriangle(), this.prefilterMaterial);
    this.passMesh.frustumCulled = false;
    this.passScene.add(this.passMesh);
    this.resize(1, 1);
  }

  private resize(width: number, height: number) {
    this.sceneTarget.setSize(width, height);
    this.screenDisplacementTarget.setSize(width, height);
    this.fogTarget.setSize(width, height);
    this.layout = postBloomLayout(width, height);
    this.upsampleUniforms._SampleScale.value = this.layout.sampleScale;
    this.layout.levels.forEach((level, index) => {
      this.downs[index]?.setSize(level.width, level.height);
      this.ups[index]?.setSize(level.width, level.height);
    });
  }

  setScreenDisplacementEnabled(enabled: boolean) {
    this.screenDisplacementEnabled = enabled;
  }

  setCameraNoise(enabled: boolean) {
    this.compositeUniforms._NoiseStrength.value = enabled ? 1 : 0;
  }

  render(
    renderer: WebGLRenderer,
    scene: Scene,
    camera: Camera,
    displacementRegion: { minX: number; minY: number; maxX: number; maxY: number } | null,
    grabsScreen: boolean,
    fog: readonly Object3D[],
  ) {
    renderer.getDrawingBufferSize(this.drawingBufferSize);
    const width = Math.max(1, Math.floor(this.drawingBufferSize.x));
    const height = Math.max(1, Math.floor(this.drawingBufferSize.y));
    if (this.sceneTarget.width !== width || this.sceneTarget.height !== height) this.resize(width, height);

    const previousTarget = renderer.getRenderTarget();
    const previousAutoClear = renderer.autoClear;
    renderer.getClearColor(this.clearColor);
    const previousClearAlpha = renderer.getClearAlpha();
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    const target = this.screenDisplacementTarget;
    const left = displacementRegion === null ? 0 : Math.max(Math.floor(displacementRegion.minX * width) - 2, 0);
    const bottom = displacementRegion === null ? 0 : Math.max(Math.floor(displacementRegion.minY * height) - 2, 0);
    const right = displacementRegion === null ? 0 : Math.min(Math.ceil(displacementRegion.maxX * width) + 2, width);
    const top = displacementRegion === null ? 0 : Math.min(Math.ceil(displacementRegion.maxY * height) + 2, height);
    if (this.screenDisplacementEnabled && right > left && top > bottom) {
      target.scissor.set(left, bottom, right - left, top - bottom);
      target.scissorTest = left > 0 || bottom > 0 || right < width || top < height;
      const layerMask = camera.layers.mask;
      camera.layers.disable(SCREEN_DISPLACEMENT_LAYER);
      camera.layers.disable(AFTER_SCREEN_DISPLACEMENT_LAYER);
      renderer.setRenderTarget(target);
      renderer.clear(true, true, true);
      if (grabsScreen) this.screenGrab.arm(width, height);
      renderer.render(scene, camera);
      this.screenGrab.finishCapture();
      camera.layers.mask = layerMask;
    }
    this.sceneTarget.resolveDepthBuffer = fog.length > 0;
    renderer.setRenderTarget(this.sceneTarget);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);
    this.screenGrab.release();
    this.compositeUniforms._FogStrength.value = fog.length > 0 ? 1 : 0;
    if (fog.length > 0) {
      renderer.setRenderTarget(this.fogTarget);
      renderer.clear(true, false, false);
      camera.layers.enable(FOG_LAYER);
      for (const volume of fog) renderer.render(volume, camera);
      camera.layers.disable(FOG_LAYER);
    }

    let source = this.sceneTarget;
    for (let index = 0; index < this.layout.levels.length; index++) {
      const target = this.downs[index];
      if (target === undefined) continue;
      const uniforms = index === 0 ? this.prefilterUniforms : this.downsampleUniforms;
      uniforms._SourceTex.value = source.texture;
      uniforms._SourceTexelSize.value.set(1 / source.width, 1 / source.height);
      this.passMesh.material = index === 0 ? this.prefilterMaterial : this.downsampleMaterial;
      renderer.setRenderTarget(target);
      renderer.render(this.passScene, this.passCamera);
      source = target;
    }

    let bloomTarget = source;
    for (let index = this.layout.levels.length - 2; index >= 0; index--) {
      const current = this.downs[index];
      const target = this.ups[index];
      if (current === undefined || target === undefined) continue;
      const weights = postBloomUpsampleWeights(index, this.layout.levels.length);
      this.upsampleUniforms._SourceTex.value = source.texture;
      this.upsampleUniforms._BloomTex.value = current.texture;
      this.upsampleUniforms._SourceTexelSize.value.set(1 / source.width, 1 / source.height);
      this.upsampleUniforms._CombineSrc.value = weights.currentLevel;
      this.upsampleUniforms._CombineDst.value = weights.upsampled;
      this.passMesh.material = this.upsampleMaterial;
      renderer.setRenderTarget(target);
      renderer.render(this.passScene, this.passCamera);
      source = target;
      bloomTarget = target;
    }

    this.noiseFrame++;
    this.compositeUniforms._BloomTex.value = bloomTarget.texture;
    this.compositeUniforms._SourceTexelSize.value.set(1 / width, 1 / height);
    this.compositeUniforms._BlueNoiseScale.value.set(width / 64, height / 64);
    this.compositeUniforms._RandomValue.value = (this.noiseFrame * 0.61803398875) % 1;
    this.passMesh.material = this.compositeMaterial;
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(this.clearColor, previousClearAlpha);
    renderer.render(this.passScene, this.passCamera);
    renderer.autoClear = previousAutoClear;
  }

  dispose() {
    this.sceneTarget.dispose();
    this.screenDisplacementTarget.dispose();
    this.fogTarget.dispose();
    this.sceneDepth.value.dispose();
    this.screenGrab.dispose();
    for (const target of [...this.downs, ...this.ups]) target.dispose();
    this.noiseTexture.dispose();
    this.prefilterMaterial.dispose();
    this.downsampleMaterial.dispose();
    this.upsampleMaterial.dispose();
    this.compositeMaterial.dispose();
    this.passMesh.geometry.dispose();
  }
}
