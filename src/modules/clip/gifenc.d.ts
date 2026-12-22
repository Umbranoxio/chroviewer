declare module 'gifenc' {
  type Palette = number[][];
  type ColorFormat = 'rgb565' | 'rgb444';

  interface FrameOptions {
    palette: Palette;
    first?: boolean;
    transparent?: boolean;
    transparentIndex?: number;
    delay?: number;
    dispose?: number;
  }

  interface Encoder {
    writeHeader(): void;
    writeFrame(indexes: Uint8Array, width: number, height: number, options: FrameOptions): void;
    bytes(): Uint8Array<ArrayBuffer>;
  }

  export function GIFEncoder(options?: { auto?: boolean }): Encoder;
  export function quantize(rgba: Uint8Array, maxColors: number, options?: { format?: ColorFormat }): Palette;
  export function applyPalette(rgba: Uint8Array, palette: Palette, format?: ColorFormat): Uint8Array;
}
