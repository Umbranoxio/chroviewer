import {
  FramebufferTexture,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  RGBFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';

const vertexShader = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const fragmentShader = /* glsl */ `
uniform sampler2D _SourceTex;
uniform vec2 _Size;

const vec3 lumaWeights = vec3(0.2126, 0.7152, 0.0722);

vec3 pixel(int x, int y) {
  return texelFetch(_SourceTex, ivec2(x, int(_Size.y) - 1 - y), 0).rgb;
}

float luma(int x, int y) {
  return (16.0 + 219.0 * dot(pixel(x, y), lumaWeights)) / 255.0;
}

float chroma(int offset, int planeSize) {
  int width = int(_Size.x) / 2;
  bool red = offset >= planeSize;
  int index = red ? offset - planeSize : offset;
  int x = (index % width) * 2;
  int y = (index / width) * 2;
  vec3 color = (pixel(x, y) + pixel(x + 1, y) + pixel(x, y + 1) + pixel(x + 1, y + 1)) * 0.25;
  float brightness = dot(color, lumaWeights);
  float difference = red ? (color.r - brightness) / 1.5748 : (color.b - brightness) / 1.8556;
  return (128.0 + 224.0 * difference) / 255.0;
}

void main() {
  int width = int(_Size.x);
  int height = int(_Size.y);
  int x = int(gl_FragCoord.x) * 4;
  int y = int(gl_FragCoord.y);
  if (y < height) {
    gl_FragColor = vec4(luma(x, y), luma(x + 1, y), luma(x + 2, y), luma(x + 3, y));
    return;
  }
  int offset = (y - height) * width + x;
  int planeSize = width * height / 4;
  gl_FragColor = vec4(
    chroma(offset, planeSize),
    chroma(offset + 1, planeSize),
    chroma(offset + 2, planeSize),
    chroma(offset + 3, planeSize)
  );
}
`;

export class YuvReadback {
  private readonly source: FramebufferTexture;
  private readonly target: WebGLRenderTarget;
  private readonly material: ShaderMaterial;
  private readonly mesh: Mesh;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly buffers: WebGLBuffer[] = [];
  private readonly data: Uint8Array<ArrayBuffer>;

  constructor(
    private readonly renderer: WebGLRenderer,
    width: number,
    height: number,
  ) {
    this.data = new Uint8Array(width * height * 1.5);
    this.source = new FramebufferTexture(width, height);
    this.source.format = RGBFormat;
    this.source.internalFormat = 'RGB8';
    this.target = new WebGLRenderTarget(width / 4, height * 1.5, {
      depthBuffer: false,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { _SourceTex: { value: this.source }, _Size: { value: new Vector2(width, height) } },
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  read(yieldTask: () => Promise<void>) {
    const { renderer, target } = this;
    const gl = renderer.getContext();
    if (!(gl instanceof WebGL2RenderingContext)) throw new Error('WebGL 2 is unavailable');
    renderer.copyFramebufferToTexture(this.source);
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
    const buffer = this.buffers.pop() ?? this.createBuffer(gl);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.readPixels(0, 0, target.width, target.height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    renderer.setRenderTarget(null);
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();

    return async () => {
      if (fence === null) throw new Error('frame readback failed');
      while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) await yieldTask();
      gl.deleteSync(fence);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.data);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      this.buffers.push(buffer);
      return this.data;
    };
  }

  private createBuffer(gl: WebGL2RenderingContext) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, this.data.byteLength, gl.STREAM_READ);
    return buffer;
  }

  dispose() {
    const gl = this.renderer.getContext();
    for (const buffer of this.buffers) gl.deleteBuffer(buffer);
    this.source.dispose();
    this.target.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
