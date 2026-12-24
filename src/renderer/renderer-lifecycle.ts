import { WebGLRenderer } from 'three';

import { fixRenderClock } from './render-clock';
import { nextRenderDeadline } from './render-frame-pacing';
import { effectivePixelRatio } from './render-scale';
import { YuvReadback } from './yuv-readback';

export interface RenderView {
  render(renderer: WebGLRenderer, beat?: number): void;
  setSize(width: number, height: number): void;
  contextRestored(): void;
}

export class RendererLifecycle {
  private renderer: WebGLRenderer | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private view: RenderView | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private frameHandle: number | null = null;
  private width = -1;
  private height = -1;
  private contextLost = false;
  private capturing = false;
  private renderScale = 1;
  private frameInterval = 0;
  private nextFrameAt = 0;
  private lastFrameAt = 0;
  private measuredAt = 0;
  private measuredFrames = 0;

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    // scene AA comes from the post pipeline's msaa target; the canvas only receives fullscreen passes
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: false,
      antialias: false,
      depth: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    });
    this.applyPixelRatio();

    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    this.resize();
    this.scheduleFrame();
  }

  setView(view: RenderView) {
    this.view = view;
    if (this.width >= 0) view.setSize(this.width, this.height);
  }

  setRenderScale(scale: number) {
    this.renderScale = scale;
    this.applyPixelRatio();
    this.resize();
  }

  setFpsCap(cap: number) {
    this.frameInterval = cap === 0 ? 0 : 1000 / cap;
    this.nextFrameAt = 0;
  }

  takeFps() {
    const elapsed = this.lastFrameAt - this.measuredAt;
    const fps = elapsed > 0 ? (this.measuredFrames * 1000) / elapsed : 0;
    this.measuredAt = this.lastFrameAt;
    this.measuredFrames = 0;
    return fps;
  }

  renderNow(beat?: number) {
    if (this.renderer === null || this.view === null || this.contextLost) return false;
    this.view.render(this.renderer, beat);
    return true;
  }

  beginCapture(width: number, height: number) {
    if (this.renderer === null || this.view === null || this.contextLost) return false;
    this.capturing = true;
    this.stopLoop();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.view.setSize(width, height);
    return true;
  }

  captureAt(milliseconds: number) {
    fixRenderClock(milliseconds);
    const rendered = this.renderNow();
    fixRenderClock(null);
    return rendered;
  }

  openReadback(width: number, height: number) {
    if (this.renderer === null) throw new Error('renderer is unavailable');
    return new YuvReadback(this.renderer, width, height);
  }

  endCapture() {
    this.capturing = false;
    this.width = -1;
    this.height = -1;
    this.applyPixelRatio();
    this.resize();
    this.scheduleFrame();
  }

  private applyPixelRatio() {
    const renderer = this.renderer;
    if (renderer === null || this.capturing) return;
    const pixelRatio = effectivePixelRatio(devicePixelRatio, this.renderScale);
    if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio);
  }

  private resize() {
    if (!this.renderer || !this.canvas || this.capturing) return;
    const parent = this.canvas.parentElement;
    const width = parent?.clientWidth ?? innerWidth;
    const height = parent?.clientHeight ?? innerHeight;
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.view?.setSize(width, height);
  }

  private readonly handleContextLost = (event: Event) => {
    event.preventDefault();
    this.contextLost = true;
    this.stopLoop();
  };

  private readonly handleContextRestored = () => {
    this.contextLost = false;
    this.view?.contextRestored();
    this.scheduleFrame();
  };

  private readonly handleVisibilityChange = () => {
    if (document.hidden) {
      this.stopLoop();
      return;
    }
    this.applyPixelRatio();
    this.resize();
    this.scheduleFrame();
  };

  private get paused() {
    return this.contextLost || this.capturing || document.hidden;
  }

  private scheduleFrame() {
    if (this.frameHandle !== null || this.paused) return;
    this.frameHandle = requestAnimationFrame(this.frame);
  }

  private readonly frame = (timestamp: number) => {
    this.frameHandle = null;
    if (this.paused) return;
    this.scheduleFrame();
    if (this.renderer === null || this.view === null) return;
    if (this.frameInterval > 0) {
      const nextFrameAt = nextRenderDeadline(timestamp, this.nextFrameAt, this.frameInterval);
      if (nextFrameAt === null) return;
      this.nextFrameAt = nextFrameAt;
    }
    this.lastFrameAt = timestamp;
    this.measuredFrames++;
    this.view.render(this.renderer);
  };

  private stopLoop() {
    if (this.frameHandle !== null) cancelAnimationFrame(this.frameHandle);
    this.frameHandle = null;
  }

  dispose() {
    this.stopLoop();
    this.resizeObserver?.disconnect();
    this.canvas?.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas?.removeEventListener('webglcontextrestored', this.handleContextRestored);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer?.dispose();
    this.renderer = null;
    this.canvas = null;
    this.view = null;
    this.width = -1;
    this.height = -1;
  }
}
