import {
  ClampToEdgeWrapping,
  CubeTextureLoader,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  Vector4,
  type Texture,
} from 'three';
import { z } from 'zod';

import type { EnvironmentBakedReflectionProbe } from './environment-runtime';
import { environmentUrl } from './environment-url';
import { PARAMETRIC_FAKE_GLOW_TEXTURE, PARAMETRIC_SLICE_TEXTURE } from './materials/light-environment-material';
import type { EnvironmentData } from './types';

const environmentHeaderSchema = z.looseObject({ version: z.literal(1), id: z.string() });
const environmentDataSchema = z.custom<EnvironmentData>((value) => environmentHeaderSchema.validate(value));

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

async function loadEnvironmentData(id: string, signal?: AbortSignal) {
  const response = await fetch(environmentUrl(`${id}.json`), { signal });
  if (!response.ok) throw new Error(`environment ${id} failed to load (${response.status})`);
  const data = environmentDataSchema.parse(await response.json());
  if (data.id !== id) throw new Error(`environment ${id} has invalid metadata`);
  return data;
}

export async function loadEnvironmentAssets(id: string, signal?: AbortSignal, loadData = loadEnvironmentData) {
  const data = await loadData(id, signal);
  const { assets, clampedAssets, linearAssets } = collectTextureAssets(data);

  const textureLoader = new TextureLoader();
  const textures = new Map<string, Texture>();
  const pending = [...assets].map(async (asset) => {
    const texture = await textureLoader.loadAsync(environmentUrl(asset));
    texture.colorSpace = linearAssets.has(asset) ? NoColorSpace : SRGBColorSpace;
    texture.wrapS = texture.wrapT = clampedAssets.has(asset) ? ClampToEdgeWrapping : RepeatWrapping;
    textures.set(asset, texture);
  });
  function loadProbe(paths: string[]) {
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    pending.push(promise);
    const texture = new CubeTextureLoader().load(paths.map(environmentUrl), () => resolve(), undefined, reject);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }

  const reflectionProbe = data.reflectionProbe && loadProbe(data.reflectionProbe);
  let bakedReflectionProbe: EnvironmentBakedReflectionProbe | undefined;
  function dispose() {
    for (const texture of textures.values()) texture.dispose();
    reflectionProbe?.dispose();
    for (const texture of bakedReflectionProbe?.textures ?? []) texture.dispose();
  }

  try {
    const baked = data.bakedReflectionProbe;
    if (baked !== undefined) {
      const [first, second] = baked.textures;
      const position = new Vector3(...baked.position);
      const halfSize = new Vector3(...baked.size).multiplyScalar(0.5);
      bakedReflectionProbe = {
        textures: [loadProbe(first), loadProbe(second)],
        position,
        boxMin: position.clone().sub(halfSize),
        boxMax: position.clone().add(halfSize),
        lightColors: Array.from({ length: 6 }, () => new Vector4()),
        lights: baked.lights,
      };
    }
    const failure = (await Promise.allSettled(pending)).find((result) => result.status === 'rejected');
    if (failure !== undefined) throw failure.reason;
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
