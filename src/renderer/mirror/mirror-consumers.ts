import { Matrix4, Mesh, ShaderMaterial, type Camera, type Material, type Object3D } from 'three';
import { z } from 'zod';

import { environmentMaterialFamily } from '../environment/materials/create-environment-material';
import { shaderNumberUniform } from '../materials/shared';
import { fillScreenRegion, includeBoxInScreenRegion, resetScreenRegion, type ScreenRegion } from '../screen-region';

const meshSchema = z.custom<Mesh>((value) => value instanceof Mesh);

function materialsFor(mesh: Mesh): Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

function visibleInHierarchy(object: Object3D) {
  let current: Object3D | null = object;
  while (current !== null) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}

export function collectMirrorConsumers(root: Object3D) {
  const consumers: Mesh[] = [];
  root.traverse((object) => {
    const mesh = meshSchema.safeParse(object);
    if (!mesh.success) return;
    if (materialsFor(mesh.data).some((material) => environmentMaterialFamily(material) === 'mirror')) {
      consumers.push(mesh.data);
    }
  });
  return consumers;
}

const viewProjection = new Matrix4();
const clip = new Matrix4();
const box: ScreenRegion = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
const region: ScreenRegion = { ...box };

export function visibleMirrorRegion(consumers: readonly Mesh[], camera: Camera) {
  resetScreenRegion(region);
  viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  for (const mesh of consumers) {
    if (!camera.layers.test(mesh.layers) || !visibleInHierarchy(mesh)) continue;
    const materials = materialsFor(mesh).filter(
      (material) => material.visible && environmentMaterialFamily(material) === 'mirror',
    );
    if (materials.length === 0) continue;
    if (mesh.geometry.boundingBox === null) mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    const bump = Math.max(
      ...materials.map((material) =>
        material instanceof ShaderMaterial ? Math.abs(shaderNumberUniform(material, '_BumpIntensity') ?? 0) : 0,
      ),
    );
    resetScreenRegion(box);
    clip.multiplyMatrices(viewProjection, mesh.matrixWorld);
    if (bounds === null || !includeBoxInScreenRegion(box, bounds, clip)) fillScreenRegion(box);
    if (box.maxX <= 0 || box.maxY <= 0 || box.minX >= 1 || box.minY >= 1) continue;
    region.minX = Math.min(region.minX, box.minX - bump);
    region.minY = Math.min(region.minY, box.minY - bump);
    region.maxX = Math.max(region.maxX, box.maxX + bump);
    region.maxY = Math.max(region.maxY, box.maxY + bump);
  }
  return region.maxX > region.minX ? region : null;
}
