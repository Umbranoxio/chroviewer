import { Mesh, type Camera, type Material, type Object3D } from 'three';
import { z } from 'zod';

import { environmentMaterialFamily } from '../environment/materials/create-environment-material';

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

export function hasVisibleMirrorConsumer(consumers: readonly Mesh[], camera: Camera) {
  return consumers.some(
    (mesh) =>
      camera.layers.test(mesh.layers) &&
      visibleInHierarchy(mesh) &&
      materialsFor(mesh).some((material) => material.visible && environmentMaterialFamily(material) === 'mirror'),
  );
}
