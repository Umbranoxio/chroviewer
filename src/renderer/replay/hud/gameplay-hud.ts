import { Group, MathUtils, type Mesh, type MeshBasicMaterial, PlaneGeometry } from 'three';
import type { Text } from 'troika-three-text';

import type { HitScoreVisualizerConfig } from '../../../core/replay/hit-score-visualizer';
import { replayPPAt, type PPCurve } from '../../../core/replay/pp';
import { buildReplayTimeline, type ReplayTimeline } from '../../../core/replay/replay-display';
import { firstComboBreakTime, replayScoreAt, type ReplayScoreState } from '../../../core/replay/scoring';
import type { Replay } from '../../../core/replay/types';
import { comboBreakAnimationAt } from './combo-break-animation';
import { FlyingScoreHud } from './flying-score-hud';
import { MultiplierPanel } from './multiplier-panel';
import {
  disposeHudText,
  formatAccuracy,
  formatPP,
  formatScore,
  hudMesh,
  hudText,
  italicizeHudText,
  rankFor,
  replayDuration,
  setHudText,
} from './primitives';
import { SongProgressPanel } from './song-progress-panel';

const scoreStackCenterX = -3.2;

export class ReplayGameplayHud {
  readonly root = new Group();

  private readonly scoreHud = new Group();
  private readonly comboPanel = new Group();
  private readonly combo = hudText('0', 0.46, [0, -0.165, 0]);
  private readonly comboLabel = hudText('COMBO', 0.33, [0, 0.165, 0]);
  private readonly score = hudText('0', 0.33, [-3.2, 1.17, -6.99]);
  private readonly rank = hudText('SS', 0.66, [-3.2, 0.48, -6.98]);
  private readonly accuracy = hudText('100.00%', 0.27, [-3.2, 0.88, -6.98]);
  private readonly multiplierPanel = new MultiplierPanel();
  private readonly songProgress = new SongProgressPanel();
  private readonly pp = hudText('0.00pp', 0.22, [3.2, 0.52, -6.97]);
  private readonly energyFill: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly comboTopLine: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly comboBottomLine: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly textMeshes: Text[];
  private readonly panelMeshes: Mesh<PlaneGeometry, MeshBasicMaterial>[];
  private readonly flyingScores = new FlyingScoreHud();
  private timeline: ReplayTimeline | null = null;
  private ppCurve: PPCurve | null = null;
  private comboBreakTime: number | null = null;
  private songDurationSeconds: number | null = null;
  private scoreStackLayout = '';

  constructor() {
    this.root.visible = false;
    this.root.renderOrder = 1000;
    this.comboPanel.position.set(-3.2, 1.775, -6.99);
    this.comboPanel.add(this.combo, this.comboLabel);
    italicizeHudText(this.comboLabel);
    italicizeHudText(this.pp);
    this.pp.visible = false;
    this.multiplierPanel.root.position.set(3.2, 1.7, -7);
    this.rank.fillOpacity = 0.5;
    this.accuracy.fillOpacity = 0.5;
    this.songProgress.root.position.set(3.2, 0.98, -6.98);
    this.textMeshes = [this.combo, this.comboLabel, this.score, this.rank, this.accuracy, this.pp];
    this.scoreHud.add(
      this.comboPanel,
      this.score,
      this.rank,
      this.accuracy,
      this.multiplierPanel.root,
      this.songProgress.root,
      this.pp,
    );
    this.root.add(this.scoreHud, this.flyingScores.root);

    this.comboTopLine = hudMesh(new PlaneGeometry(1, 0.04));
    this.comboTopLine.position.set(-3.2, 2.18, -7);
    this.comboBottomLine = hudMesh(new PlaneGeometry(1, 0.04));
    this.comboBottomLine.position.set(-3.2, 1.41, -7);

    const energyBackground = hudMesh(new PlaneGeometry(1.94, 0.09), 0.75, 0x000000);
    energyBackground.position.set(0, -0.64, -7.75);
    energyBackground.renderOrder = 999;
    const energyGeometry = new PlaneGeometry(1.908, 0.06).translate(0.954, 0, 0);
    this.energyFill = hudMesh(energyGeometry);
    this.energyFill.position.set(-0.954, -0.64, -7.73);
    const emptyEnergyIcon = hudMesh(new PlaneGeometry(0.12, 0.12), 0.25);
    emptyEnergyIcon.position.set(-1.1, -0.64, -7.73);
    emptyEnergyIcon.rotation.z = Math.PI / 4;
    const fullEnergyIcon = hudMesh(new PlaneGeometry(0.12, 0.12), 0.25);
    fullEnergyIcon.position.set(1.06, -0.64, -7.73);
    fullEnergyIcon.rotation.z = Math.PI / 4;

    this.panelMeshes = [
      this.comboTopLine,
      this.comboBottomLine,
      energyBackground,
      this.energyFill,
      emptyEnergyIcon,
      fullEnergyIcon,
    ];
    this.scoreHud.add(...this.panelMeshes);
  }

  setReplay(replay: Replay | null, hitScoreVisualizer?: HitScoreVisualizerConfig | null) {
    this.timeline =
      replay === null
        ? null
        : hitScoreVisualizer === undefined
          ? buildReplayTimeline(replay)
          : buildReplayTimeline(replay, hitScoreVisualizer);
    this.comboBreakTime = replay === null ? null : firstComboBreakTime(replay);
    this.root.visible = replay !== null;
    this.scoreHud.visible = replay !== null && replay.scores.length > 0;
    this.flyingScores.clear();
    this.updateComboBreak(0);
    if (this.timeline !== null) {
      this.refreshDuration();
      this.updateState(replayScoreAt(this.timeline, 0), 0);
    }
  }

  setSongDuration(duration: number | null) {
    this.songDurationSeconds = duration;
    this.refreshDuration();
  }

  setPPCurve(curve: PPCurve | null) {
    this.ppCurve = curve;
    this.pp.visible = curve !== null;
  }

  setEnabled(enabled: boolean) {
    this.root.visible = enabled && this.timeline !== null;
  }

  setHitScoreVisualizer(hitScoreVisualizer: HitScoreVisualizerConfig | null) {
    if (this.timeline === null) return;
    this.timeline = { ...this.timeline, hitScoreVisualizer };
    this.flyingScores.clear();
  }

  refreshTimeline() {
    const timeline = this.timeline;
    if (timeline === null) return;
    this.timeline = buildReplayTimeline(timeline.replay, timeline.hitScoreVisualizer);
    this.comboBreakTime = firstComboBreakTime(timeline.replay);
    this.scoreHud.visible = timeline.replay.scores.length > 0;
    this.refreshDuration();
  }

  update(time: number) {
    const timeline = this.timeline;
    if (timeline === null) return;
    const state = replayScoreAt(timeline, time);
    this.updateState(state, time);
    if (this.ppCurve !== null) {
      setHudText(this.pp, `${formatPP(replayPPAt(timeline.replay, state, time, this.ppCurve))}pp`);
    }
    this.songProgress.update(time);
    this.flyingScores.update(timeline, time);
    this.updateComboBreak(time);
  }

  dispose() {
    this.flyingScores.clear();
    this.multiplierPanel.dispose();
    this.songProgress.dispose();
    for (const text of this.textMeshes) disposeHudText(text);
    for (const mesh of this.panelMeshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }

  private updateState(state: ReplayScoreState, time: number) {
    setHudText(this.combo, String(state.combo));
    this.updateScoreStack(formatScore(state.score), formatAccuracy(state.accuracy), rankFor(state.accuracy));
    this.multiplierPanel.update(state.multiplier, state.multiplierProgress, time - state.multiplierIncreasedAt);
    this.energyFill.scale.x = state.energy;
  }

  private refreshDuration() {
    const replay = this.timeline?.replay;
    if (replay === undefined) return;
    this.songProgress.setDuration(replayDuration(replay, this.songDurationSeconds));
  }

  private updateComboBreak(time: number) {
    const elapsed = this.comboBreakTime === null ? null : time - this.comboBreakTime;
    const state = comboBreakAnimationAt(elapsed);
    this.comboTopLine.visible = state.linesVisible;
    this.comboBottomLine.visible = state.linesVisible;
    this.comboTopLine.material.opacity = state.lineAlpha;
    this.comboBottomLine.material.opacity = state.lineAlpha;
    this.comboTopLine.position.x = -3.2 + state.topLineX;
    this.comboBottomLine.position.x = -3.2 + state.bottomLineX;
    this.comboTopLine.scale.x = state.lineScaleX;
    this.comboBottomLine.scale.x = state.lineScaleX;
    this.comboPanel.scale.set(state.comboScaleX, state.comboScaleY, 1);
    this.comboPanel.rotation.z = MathUtils.degToRad(state.comboRotationDegrees);
    this.comboPanel.position.z = -6.99 - state.comboDepth;
  }

  private updateScoreStack(score: string, accuracy: string, rank: string) {
    const layout = `${score}\0${accuracy}\0${rank}`;
    if (layout === this.scoreStackLayout) return;
    this.scoreStackLayout = layout;
    this.score.text = score;
    this.accuracy.text = accuracy;
    this.rank.text = rank;

    const texts = [this.score, this.accuracy, this.rank];
    let pending = texts.length;
    const align = () => {
      if (--pending > 0) return;
      for (const text of texts) {
        const bounds = text.textRenderInfo?.visibleBounds;
        if (bounds !== undefined) {
          const opticalOffset = text === this.accuracy ? 0.03 : 0;
          text.position.x = scoreStackCenterX - (bounds[0] + bounds[2]) / 2 + opticalOffset;
        }
      }
    };
    for (const text of texts) text.sync(align);
  }
}
