import {
  ClampToEdgeWrapping,
  CubeTexture,
  HalfFloatType,
  MirroredRepeatWrapping,
  NoColorSpace,
  OrthographicCamera,
  PerspectiveCamera,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLRenderTarget,
  Color,
  type Object3D,
  type WebGLRenderer,
} from 'three';

import type { ConvertedSaber } from './schema';

type TextureSource = ConvertedSaber['textures'][number];
type CameraSource = Extract<TextureSource, { kind: 'camera' }>;

const wrapModes = [RepeatWrapping, ClampToEdgeWrapping, MirroredRepeatWrapping, MirroredRepeatWrapping];
const maxRenderSize = 1024;

export function createSaberTextures(sources: readonly TextureSource[]) {
  const videos: ((time: number) => void)[] = [];
  const cameras: { source: CameraSource; target: WebGLRenderTarget }[] = [];
  let seconds = Number.NaN;
  let renderedSeconds = Number.NaN;

  const textures = sources.map((source) => {
    const texture = createTexture(source);
    texture.wrapS = wrapModes[source.wrap[0]] ?? RepeatWrapping;
    texture.wrapT = wrapModes[source.wrap[1]] ?? RepeatWrapping;
    return texture;
  });

  function createTexture(source: TextureSource) {
    if (source.kind === 'camera') {
      const target = new WebGLRenderTarget(
        Math.min(source.size[0], maxRenderSize),
        Math.min(source.size[1], maxRenderSize),
        { type: HalfFloatType },
      );
      cameras.push({ source, target });
      return target.texture;
    }
    if (source.kind === 'video') {
      const { columns, count, duration } = source;
      const [width, height] = source.size;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      const texture = new Texture(canvas);
      texture.colorSpace = SRGBColorSpace;
      const sheet = new Image();
      let shown = -1;
      videos.push((time) => {
        const frame = duration === 0 ? 0 : Math.floor(((Math.max(time, 0) % duration) / duration) * count) % count;
        if (context === null || !sheet.complete || sheet.naturalWidth === 0 || frame === shown) return;
        shown = frame;
        context.drawImage(
          sheet,
          (frame % columns) * width,
          Math.floor(frame / columns) * height,
          width,
          height,
          0,
          0,
          width,
          height,
        );
        texture.needsUpdate = true;
      });
      sheet.src = source.data;
      return texture;
    }
    const { data, srgb } = source;
    const texture = Array.isArray(data) ? new CubeTexture() : new Texture();
    const urls = Array.isArray(data) ? data : [data];
    let loaded = 0;
    const elements = urls.map((url) => {
      const image = new Image();
      image.onload = () => {
        loaded++;
        if (loaded === urls.length) {
          texture.image = Array.isArray(data) ? elements : elements[0];
          texture.needsUpdate = true;
        }
      };
      image.src = url;
      return image;
    });
    texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    return texture;
  }

  return {
    textures,
    isRendered: (index: number) => sources[index]?.kind === 'camera',
    update(time: number) {
      seconds = time;
      for (const showFrame of videos) showFrame(time);
    },
    renderCameras(renderer: WebGLRenderer, nodes: ReadonlyMap<number, Object3D>, rootOf: (node: Object3D) => Object3D) {
      if (cameras.length === 0 || renderedSeconds === seconds) return;
      renderedSeconds = seconds;
      const previousTarget = renderer.getRenderTarget();
      const previousColor = renderer.getClearColor(new Color());
      const previousAlpha = renderer.getClearAlpha();
      const { autoClear } = renderer;
      renderer.autoClear = true;
      for (const { source, target } of cameras) {
        const node = source.node === null ? undefined : nodes.get(source.node);
        const [red, green, blue, alpha] = source.clearColor;
        renderer.setClearColor(new Color().setRGB(red, green, blue), alpha);
        renderer.setRenderTarget(target);
        if (node === undefined) {
          renderer.clear();
          continue;
        }
        const root = rootOf(node);
        root.updateMatrixWorld(true);
        renderer.render(root, placeCamera(source, node));
      }
      renderer.setRenderTarget(previousTarget);
      renderer.setClearColor(previousColor, previousAlpha);
      renderer.autoClear = autoClear;
    },
    dispose() {
      for (const texture of textures) texture.dispose();
      for (const { target } of cameras) target.dispose();
    },
  };
}

function placeCamera({ near, far, fov, orthographicSize, size }: CameraSource, node: Object3D) {
  const aspect = size[0] / size[1];
  const camera =
    orthographicSize === null
      ? new PerspectiveCamera(fov, aspect, near, far)
      : new OrthographicCamera(
          -orthographicSize * aspect,
          orthographicSize * aspect,
          orthographicSize,
          -orthographicSize,
          near,
          far,
        );
  camera.position.setFromMatrixPosition(node.matrixWorld);
  camera.up.setFromMatrixColumn(node.matrixWorld, 1).normalize();
  camera.lookAt(new Vector3().setFromMatrixColumn(node.matrixWorld, 2).add(camera.position));
  camera.updateMatrixWorld();
  return camera;
}
