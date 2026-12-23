import { FramebufferTexture, HalfFloatType, LinearFilter, Vector4, type WebGLRenderer } from 'three';

export class ScreenGrab {
  readonly texelSize = new Vector4(1, 1, 1, 1);
  private readonly texture = new FramebufferTexture(1, 1);
  private state: 'off' | 'armed' | 'captured' = 'off';

  constructor() {
    this.texture.type = HalfFloatType;
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
  }

  arm(width: number, height: number) {
    if (this.texture.image.width !== width || this.texture.image.height !== height) {
      this.texture.dispose();
      this.texture.image.width = width;
      this.texture.image.height = height;
      this.texture.needsUpdate = true;
      this.texelSize.set(1 / width, 1 / height, width, height);
    }
    this.state = 'armed';
  }

  finishCapture() {
    if (this.state === 'armed') this.state = 'off';
  }

  release() {
    this.state = 'off';
  }

  sample(renderer: WebGLRenderer) {
    if (this.state === 'off') return null;
    if (this.state === 'armed') {
      renderer.copyFramebufferToTexture(this.texture);
      this.state = 'captured';
    }
    return this.texture;
  }

  dispose() {
    this.texture.dispose();
  }
}
