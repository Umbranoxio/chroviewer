import {
  ClampToEdgeWrapping,
  CubeTextureLoader,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  Vector4,
  type CubeTexture,
  type Texture,
} from 'three';

import type { EnvironmentBakedReflectionProbe } from './environment-runtime';
import { loadEnvironmentData } from './environment-worker-client';
import { PARAMETRIC_FAKE_GLOW_TEXTURE, PARAMETRIC_SLICE_TEXTURE } from './materials/light-environment-material';
import type { EnvironmentData } from './types';

export interface LoadedEnvironmentAssets {
  data: EnvironmentData;
  textures: ReadonlyMap<string, Texture>;
  reflectionProbe?: CubeTexture;
  bakedReflectionProbe?: EnvironmentBakedReflectionProbe;
  dispose: () => void;
}

type EnvironmentDataLoader = (id: string, signal?: AbortSignal) => Promise<EnvironmentData>;

const LINEAR_TEXTURE_PROPERTIES = [
  '_NormalTex',
  '_MaskTex',
  '_Mask2Tex',
  '_DisplacementTex',
  '_NoiseTex',
  '_DistortTex',
  '_MetalSmoothnessTex',
  '_DirtDetailTex',
  '_EmissionTex',
  '_EmissionMask',
  '_SecondaryEmissionMask',
  '_NormalTexture',
];

export async function loadEnvironmentAssets(
  id: string,
  signal?: AbortSignal,
  loadData: EnvironmentDataLoader = loadEnvironmentData,
): Promise<LoadedEnvironmentAssets> {
  const data = await loadData(id, signal);
  const { assets, clampedAssets, linearAssets } = collectTextureAssets(data);

  const textureLoader = new TextureLoader();
  const textures = new Map<string, Texture>();
  let reflectionProbe: CubeTexture | undefined;
  let bakedReflectionProbe: EnvironmentBakedReflectionProbe | undefined;
  function dispose() {
    for (const texture of textures.values()) texture.dispose();
    reflectionProbe?.dispose();
    for (const texture of bakedReflectionProbe?.textures ?? []) texture.dispose();
  }

  try {
    // settle all concurrent texture loads before disposing so nothing leaks after rejection
    let textureFailure: { cause: unknown } | undefined;
    await Promise.all(
      [...assets].map(async (asset) => {
        try {
          const texture = await textureLoader.loadAsync(`${import.meta.env.BASE_URL}environments/${asset}`);
          texture.colorSpace = linearAssets.has(asset) ? NoColorSpace : SRGBColorSpace;
          texture.wrapS = clampedAssets.has(asset) ? ClampToEdgeWrapping : RepeatWrapping;
          texture.wrapT = clampedAssets.has(asset) ? ClampToEdgeWrapping : RepeatWrapping;
          textures.set(asset, texture);
        } catch (cause) {
          textureFailure ??= { cause };
        }
      }),
    );
    if (textureFailure !== undefined) throw textureFailure.cause;
    signal?.throwIfAborted();
    reflectionProbe =
      data.reflectionProbe === undefined
        ? undefined
        : await new CubeTextureLoader().loadAsync(
            data.reflectionProbe.map((asset) => `${import.meta.env.BASE_URL}environments/${asset}`),
          );
    if (reflectionProbe !== undefined) reflectionProbe.colorSpace = SRGBColorSpace;
    if (data.bakedReflectionProbe !== undefined) {
      const [first, second] = data.bakedReflectionProbe.textures;
      const probeTextures: [CubeTexture, CubeTexture] = await Promise.all([
        new CubeTextureLoader().loadAsync(first.map((asset) => `${import.meta.env.BASE_URL}environments/${asset}`)),
        new CubeTextureLoader().loadAsync(second.map((asset) => `${import.meta.env.BASE_URL}environments/${asset}`)),
      ]);
      for (const texture of probeTextures) texture.colorSpace = SRGBColorSpace;
      const position = new Vector3(...data.bakedReflectionProbe.position);
      const halfSize = new Vector3(...data.bakedReflectionProbe.size).multiplyScalar(0.5);
      bakedReflectionProbe = {
        textures: probeTextures,
        position,
        boxMin: position.clone().sub(halfSize),
        boxMax: position.clone().add(halfSize),
        lightColors: Array.from({ length: 6 }, () => new Vector4()),
        lights: data.bakedReflectionProbe.lights,
      };
    }
    signal?.throwIfAborted();
    return { data, textures, reflectionProbe, bakedReflectionProbe, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

function collectTextureAssets(data: EnvironmentData) {
  const assets = new Set<string>();
  const clampedAssets = new Set<string>();
  const linearAssets = new Set<string>();

  for (const material of Object.values(data.materials)) {
    if (material.shader === 'ChroMapper/Parametric Box Fake Glow') assets.add(PARAMETRIC_FAKE_GLOW_TEXTURE);
    if (material.shader === 'ChroMapper/Parametric Slice Billboard') {
      assets.add(PARAMETRIC_SLICE_TEXTURE);
      clampedAssets.add(material.textures?._MainTex?.asset ?? PARAMETRIC_SLICE_TEXTURE);
    }
    const materialTextures = material.textures;
    if (materialTextures === undefined) continue;
    for (const texture of Object.values(materialTextures)) assets.add(texture.asset);
    for (const property of LINEAR_TEXTURE_PROPERTIES) {
      const asset = materialTextures[property]?.asset;
      if (asset !== undefined) linearAssets.add(asset);
    }
    const main = materialTextures._MainTex;
    if (
      main !== undefined &&
      material.keywords.includes('_ALPHACHANNEL_RED') &&
      !material.keywords.includes('TEXTURE_COLOR')
    ) {
      linearAssets.add(main.asset);
    }
  }

  for (const system of data.particleSystems ?? []) {
    assets.add(system.texture);
    clampedAssets.add(system.texture);
    if (system.alphaChannelRed) linearAssets.add(system.texture);
  }

  return { assets, clampedAssets, linearAssets };
}
