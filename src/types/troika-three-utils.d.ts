declare module 'troika-three-utils' {
  import type { Material } from 'three';

  export function createDerivedMaterial<T extends Material>(
    base: T,
    options: { chained: boolean; vertexMainIntro: string; fragmentMainIntro: string },
  ): T;
}
