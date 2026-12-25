import { Group, MathUtils, Matrix4, PlaneGeometry } from 'three';

import { disposeHudText, hudMesh, hudText, italicizeHudText, setHudText } from './primitives';

const barWidth = 1;
const longSong = 600;
const lean = new Matrix4().makeShear(0, 0, 0.18, 0, 0, 0);

function leaningBar(width: number, height: number, opacity?: number) {
  return hudMesh(new PlaneGeometry(width, height).applyMatrix4(lean), opacity);
}

function clockText(opacity: number, right: number, left: number) {
  const root = new Group();
  const minutes = hudText('0', 0.24, [right, 0, 0], 'middle', 'right');
  const dots = [0.055, -0.02].map((y) => {
    const dot = leaningBar(0.026, 0.028, opacity);
    dot.position.set((right + left) / 2 + y * 0.18, y, 0);
    root.add(dot);
    return dot;
  });
  const seconds = hudText('00', 0.24, [left, 0, 0], 'middle', 'left');
  for (const text of [minutes, seconds]) {
    text.fillOpacity = opacity;
    italicizeHudText(text);
    root.add(text);
  }
  return { root, minutes, seconds, dots };
}

export class SongProgressPanel {
  readonly root = new Group();

  private readonly background = leaningBar(barWidth, 0.06, 0.25);
  private readonly fill = hudMesh(new PlaneGeometry(1, 0.06).translate(0.5, 0, 0));
  private readonly handle = leaningBar(0.049, 0.1);
  private readonly separator = leaningBar(0.028, 0.16, 0.5);
  private readonly elapsed = clockText(1, -0.345, -0.272);
  private readonly total = clockText(0.5, 0.18, 0.252);
  private duration = 0;

  constructor() {
    this.fill.position.x = -barWidth / 2;
    this.separator.position.set(-0.015, -0.205, 0);
    this.elapsed.root.position.y = -0.22;
    this.total.root.position.y = -0.22;
    this.root.add(this.background, this.fill, this.handle, this.separator, this.elapsed.root, this.total.root);
  }

  setDuration(duration: number) {
    this.duration = duration;
    setClock(this.total, duration, 1);
    this.total.root.position.x = duration >= longSong ? 0.063 : 0;
  }

  update(time: number) {
    const progress = this.duration === 0 ? 0 : MathUtils.clamp(time / this.duration, 0, 1);
    this.fill.scale.x = progress;
    this.fill.visible = progress > 0;
    this.handle.position.x = (progress - 0.5) * barWidth;
    setClock(this.elapsed, Math.min(time, this.duration), this.duration >= longSong ? 2 : 1);
  }

  dispose() {
    for (const mesh of [
      this.background,
      this.fill,
      this.handle,
      this.separator,
      ...this.elapsed.dots,
      ...this.total.dots,
    ]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    for (const { minutes, seconds } of [this.elapsed, this.total]) {
      disposeHudText(minutes);
      disposeHudText(seconds);
    }
  }
}

function setClock({ minutes, seconds }: ReturnType<typeof clockText>, time: number, minuteDigits: number) {
  const total = Math.max(0, Math.floor(time));
  setHudText(minutes, String(Math.floor(total / 60)).padStart(minuteDigits, '0'));
  setHudText(seconds, String(total % 60).padStart(2, '0'));
}
