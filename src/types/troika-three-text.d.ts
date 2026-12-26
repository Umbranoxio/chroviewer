declare module 'troika-three-text' {
  import { Mesh, type BufferGeometry, type ColorRepresentation, type Material, type Object3DEventMap } from 'three';

  export function createTextDerivedMaterial<T extends Material>(baseMaterial: T): T;

  interface TextEventMap extends Object3DEventMap {
    syncstart: object;
    synccomplete: object;
    syncerror: { error: Error };
  }

  export class Text extends Mesh<BufferGeometry, Material | Material[], TextEventMap> {
    text: string;
    font: string | null;
    fontSize: number;
    clipRect: number[] | null;
    color: ColorRepresentation;
    fillOpacity: number;
    outlineWidth: number | string;
    outlineColor: ColorRepresentation;
    outlineOpacity: number;
    anchorX: number | string;
    anchorY: number | string;
    textAlign: string;
    maxWidth: number;
    depthOffset: number;
    readonly textRenderInfo: {
      glyphBounds: Float32Array;
      glyphAtlasIndices: Float32Array;
      blockBounds: [number, number, number, number];
      visibleBounds: [number, number, number, number];
    } | null;
    sync(callback?: () => void): void;
    dispose(): void;
  }
}
