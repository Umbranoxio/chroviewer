import { DoubleSide, Group, MathUtils, RingGeometry } from 'three';

import { evaluateAnimationCurve, curveFromKeys } from '../../environment/animation-curve';
import { disposeHudText, hudMesh, hudText, italicizeHudText, setHudText } from './primitives';

const ringSegments = 128;
const popDuration = 0.83;

const textLayers = [
  { opacity: 1, scale: 1.96, depth: 1.48 },
  { opacity: 0.5, scale: 1.72, depth: 0.98 },
  { opacity: 0.25, scale: 1.48, depth: 0.49 },
];
const pop = curveFromKeys([
  [0, 0],
  [0.13, 1],
  [0.55, 1],
  [popDuration, 0],
]);
const wobble = curveFromKeys([
  [0.13, 0],
  [0.18, 7.8],
  [0.28, -5.9],
  [0.35, 9.8],
  [0.43, -11.7],
  [0.55, 0],
]);
const pulseScale = curveFromKeys([
  [0, 1],
  [0.13, 1.5],
  [0.55, 2],
  [popDuration, 3.9],
]);
const pulseOpacity = curveFromKeys([
  [0, 0.1],
  [0.55, 0.12],
  [popDuration, 0],
]);

function ring(opacity?: number) {
  const mesh = hudMesh(new RingGeometry(0.43, 0.488, ringSegments, 1, Math.PI / 2, -Math.PI * 2), opacity);
  mesh.material.side = DoubleSide;
  return mesh;
}

export class MultiplierPanel {
  readonly root = new Group();

  private readonly background = ring(0.25);
  private readonly progress = ring();
  private readonly pulse = ring(0);
  private readonly layers = textLayers.map((settings) => {
    const root = new Group();
    const number = hudText('1', 0.6, [0.05, 0, 0]);
    const symbol = hudText('x', 0.3, [-0.121, 0.147, 0]);
    for (const text of [number, symbol]) {
      text.fillOpacity = settings.opacity;
      italicizeHudText(text);
    }
    root.position.set(-0.013, -0.058, 0);
    root.add(number, symbol);
    return { ...settings, root, number, symbol };
  });

  constructor() {
    this.background.renderOrder = 999;
    this.root.add(this.background, this.progress, this.pulse, ...this.layers.map(({ root }) => root));
  }

  update(multiplier: number, progress: number, sinceIncrease: number) {
    for (const { number } of this.layers) setHudText(number, String(multiplier));
    this.progress.geometry.setDrawRange(0, Math.round(MathUtils.clamp(progress, 0, 1) * ringSegments) * 6);

    const popping = sinceIncrease >= 0 && sinceIncrease < popDuration;
    const amount = popping ? evaluateAnimationCurve(pop, sinceIncrease) : 0;
    for (const { root, scale, depth } of this.layers) {
      root.scale.setScalar(1 + (scale - 1) * amount);
      root.position.z = depth * amount;
    }
    const front = this.layers[0]?.root;
    if (front !== undefined) {
      front.rotation.z = popping ? MathUtils.degToRad(evaluateAnimationCurve(wobble, sinceIncrease)) : 0;
    }
    this.pulse.visible = popping;
    if (!popping) return;
    this.pulse.scale.setScalar(evaluateAnimationCurve(pulseScale, sinceIncrease));
    this.pulse.material.opacity = evaluateAnimationCurve(pulseOpacity, sinceIncrease);
  }

  dispose() {
    for (const mesh of [this.background, this.progress, this.pulse]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    for (const { number, symbol } of this.layers) {
      disposeHudText(number);
      disposeHudText(symbol);
    }
  }
}
