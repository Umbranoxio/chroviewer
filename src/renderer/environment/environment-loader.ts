import type { ChromaEnvironmentData } from '../../core/chroma-environment';
import { buildChromaEnvironmentVariant } from './chroma-environment';
import { CHROMA_MATERIAL_SUPPORT_ID, mergeChromaMaterialPresets } from './chroma-material-assets';
import { loadEnvironmentAssets } from './environment-assets';
import { buildEnvironmentGlsColors } from './environment-gls-color';
import { buildEnvironmentGlsFxGroups } from './environment-gls-fx';
import { buildEnvironmentLighting } from './environment-lighting';
import { buildEnvironmentMotion } from './environment-motion';
import { buildEnvironmentReflections } from './environment-reflections';
import type { LoadedEnvironment } from './environment-runtime';
import { buildEnvironmentScene } from './environment-scene-builder';
import type { EnvironmentMaterialContext } from './materials/material-context';
import type { EnvironmentData } from './types';

export function buildEnvironment(
  data: EnvironmentData,
  materialContext: EnvironmentMaterialContext,
  chromaEnvironment?: ChromaEnvironmentData,
): LoadedEnvironment {
  const variant =
    chromaEnvironment === undefined
      ? {
          data,
          tracks: new Map<string, number[]>(),
          materialTracks: new Map<string, string[]>(),
          fogTracks: new Set<string>(),
          tubeTracks: new Map<string, number[]>(),
          source: undefined,
        }
      : buildChromaEnvironmentVariant(data, chromaEnvironment);
  const scene = buildEnvironmentScene(variant.data, materialContext, chromaEnvironment !== undefined);
  const lighting = buildEnvironmentLighting(variant.data, materialContext, scene);
  const reflections = buildEnvironmentReflections(variant.data, scene, lighting);
  const motion = buildEnvironmentMotion(variant.data, scene.nodes);
  const glsColorGroups = buildEnvironmentGlsColors(variant.data, scene, lighting);
  const glsFxGroups = buildEnvironmentGlsFxGroups(variant.data, scene.objectShaderMaterials, scene.nodes);
  scene.root.traverse((node) => {
    node.updateMatrix();
    node.matrixAutoUpdate = false;
  });
  scene.root.updateMatrixWorld(true);

  return {
    root: scene.root,
    lightSegments: lighting.lightSegments,
    materialLights: lighting.materialLights,
    backgroundGradient: lighting.backgroundGradient,
    rotations: motion.rotations,
    ringGroups: motion.ringGroups,
    glsColorGroups,
    glsRotationGroups: motion.glsRotationGroups,
    glsTranslationGroups: motion.glsTranslationGroups,
    glsFxGroups,
    eventSwitches: scene.eventSwitches,
    boostSwitches: scene.boostSwitches,
    directionalLights: lighting.directionalLights,
    bakedReflectionProbe: materialContext.bakedReflectionProbe,
    data: variant.data,
    chromaEnvironment: variant.source,
    chromaTracks: new Map(
      [...variant.tracks].map(([track, indices]) => [track, indices.flatMap((index) => scene.nodes[index] ?? [])]),
    ),
    chromaMaterialTracks: new Map(
      [...variant.materialTracks].map(([track, names]) => [
        track,
        [
          ...new Set(
            variant.data.objects.flatMap((object, index) =>
              object.materials?.some((name) => name !== null && names.includes(name))
                ? (scene.objectShaderMaterials[index] ?? [])
                : [],
            ),
          ),
        ],
      ]),
    ),
    chromaFogTracks: variant.fogTracks,
    chromaTubeTracks: new Map(
      [...variant.tubeTracks].map(([track, indices]) => [
        track,
        indices.flatMap((index) => {
          const prefix = `${String(index)}:ParametricBloomFogLightController:`;
          const parametric = [...lighting.parametricTargets]
            .filter(([key]) => key.startsWith(prefix))
            .map(([, target]) => target);
          const segments = [...new Set(parametric.flatMap((target) => target.segments))];
          const parametricMaterialLights = parametric.flatMap((target) => target.materialLights);
          const materialLights = [
            ...new Set([
              ...parametricMaterialLights,
              ...lighting.materialLights.filter((light) => light.node === scene.nodes[index]),
            ]),
          ];
          return segments.length === 0 && materialLights.length === 0 ? [] : [{ segments, materialLights }];
        }),
      ]),
    ),
    applyChromaRemoval: scene.applyChromaRemoval,
    enforceChromaRemoval: scene.enforceChromaRemoval,
    applyConstraints: scene.applyConstraints,
    syncInstancedMeshes: scene.syncInstancedMeshes,
    particles: scene.particles,
    applyReflections: reflections.apply,
    dispose() {
      reflections.dispose();
      scene.disposeInstancedMeshes();
      for (const geometry of scene.geometries.values()) geometry.dispose();
      for (const material of scene.materialInstances) material.dispose();
    },
  };
}

export async function loadEnvironment(
  id: string,
  materialContext: EnvironmentMaterialContext,
  signal?: AbortSignal,
  chromaEnvironment?: ChromaEnvironmentData,
) {
  const needsSupport = chromaEnvironment?.enhancements.some((enhancement) => enhancement.geometry !== undefined);
  const [main, support] = await Promise.allSettled([
    loadEnvironmentAssets(id, signal),
    needsSupport ? loadEnvironmentAssets(CHROMA_MATERIAL_SUPPORT_ID, signal) : undefined,
  ]);

  function disposeAssets() {
    if (main.status === 'fulfilled') main.value.dispose();
    if (support.status === 'fulfilled') support.value?.dispose();
  }

  try {
    if (main.status === 'rejected') throw main.reason;
    if (support.status === 'rejected') throw support.reason;
    const { data, textures, reflectionProbe, bakedReflectionProbe } = main.value;
    const presets = support.value;
    const environment = buildEnvironment(
      presets ? mergeChromaMaterialPresets(data, presets.data) : data,
      {
        ...materialContext,
        textures: presets ? new Map([...textures, ...presets.textures]) : textures,
        reflectionProbe,
        bakedReflectionProbe,
      },
      chromaEnvironment,
    );
    const disposeEnvironment = environment.dispose;
    environment.dispose = () => {
      disposeEnvironment();
      disposeAssets();
    };
    return environment;
  } catch (error) {
    disposeAssets();
    throw error;
  }
}
