import { Quaternion, Vector3, type Object3D } from 'three';

import type {
  EventBox,
  FloatFxEvent,
  LightRotationEvent,
  LightTransformEventBox,
  LightTranslationEvent,
} from '../../core/beatmap/types';
import { expandGlsEvents } from '../../core/lighting/gls-events';
import {
  floatFxTween,
  glsRotationTween,
  sampleGlsFloat,
  sampleGlsRotationTween,
  translationTween,
} from '../../core/lighting/gls-sampling';
import {
  createLightPairRotationSampler,
  createLightRotationSampler,
  deterministicRotationRandom,
} from '../../core/lighting/light-rotation';
import {
  createRingPositionSampler,
  createRingRotationSampler,
  deterministicRingRandom,
} from '../../core/lighting/ring-motion';
import type { MapRenderData } from '../../core/placement/map-render-data';
import type {
  EnvironmentGlsFxTarget,
  EnvironmentGlsTransformEntry,
  LoadedEnvironment,
} from '../environment/environment-runtime';
import { menuLightshowRandom } from './menu-lightshow';

interface GlsRotationRuntime {
  entry: EnvironmentGlsTransformEntry;
  tween: ReturnType<typeof glsRotationTween>;
  initial: { target: Object3D; value: Quaternion }[];
}

interface GlsTranslationRuntime {
  entry: EnvironmentGlsTransformEntry;
  tween: ReturnType<typeof translationTween>;
  initial: { target: Object3D; value: Vector3 }[];
}

interface GlsFxRuntime {
  targets: EnvironmentGlsFxTarget[];
  tween: ReturnType<typeof floatFxTween>;
  trigger: boolean;
}

interface RingRuntime {
  group: LoadedEnvironment['ringGroups'][number];
  fullRotation?: ReturnType<typeof createRingRotationSampler>;
  restingRotation?: ReturnType<typeof createRingRotationSampler>;
  fullPosition?: ReturnType<typeof createRingPositionSampler>;
  restingPosition?: ReturnType<typeof createRingPositionSampler>;
}

interface RotationRuntime {
  rotation: LoadedEnvironment['rotations'][number];
  full: (beat: number) => number;
  resting: (beat: number) => number;
}

type TransformRuntimeMode =
  | { kind: 'idle' }
  | { kind: 'menu'; environment: LoadedEnvironment; seed: number }
  | {
      kind: 'map';
      rings: RingRuntime[];
      rotations: RotationRuntime[];
      glsRotations: GlsRotationRuntime[];
      glsTranslations: GlsTranslationRuntime[];
      glsFx: GlsFxRuntime[];
    };

const zAxis = new Vector3(0, 0, 1);
const degToRad = Math.PI / 180;

export class EnvironmentTransformRuntime {
  private readonly rotationQuaternion = new Quaternion();
  private readonly rotationAxis = new Vector3();
  private readonly changedMatrices = new Set<Object3D>();
  private mode: TransformRuntimeMode = { kind: 'idle' };

  rebuild(
    environment: LoadedEnvironment,
    data: MapRenderData,
    jsonTimeToSongBpmTime: (jsonTime: number) => number,
    eventsForType: (eventType: number) => MapRenderData['lightEvents'],
  ) {
    const rings = environment.ringGroups.map((group) => {
      const runtime: RingRuntime = { group };
      if (group.rotationConfig !== undefined && group.rotationEventType !== undefined) {
        const random = deterministicRingRandom(group.seed);
        runtime.fullRotation = createRingRotationSampler(
          eventsForType(group.rotationEventType),
          data.songBpm,
          group.initialRotations,
          group.rotationConfig,
          random,
        );
        runtime.restingRotation = createRingRotationSampler(
          [],
          data.songBpm,
          group.initialRotations,
          group.rotationConfig,
          random,
        );
      }
      if (group.positionConfig !== undefined && group.positionEventType !== undefined) {
        runtime.fullPosition = createRingPositionSampler(
          eventsForType(group.positionEventType),
          data.songBpm,
          group.positionConfig,
        );
        runtime.restingPosition = createRingPositionSampler([], data.songBpm, group.positionConfig);
      }
      return runtime;
    });
    const rotations = environment.rotations.map((rotation) => {
      const random = deterministicRotationRandom(rotation.seed);
      function create(source: MapRenderData['lightEvents']) {
        return rotation.pair === undefined
          ? createLightRotationSampler(source, data.songBpm, rotation.speedMultiplier, random)
          : createLightPairRotationSampler(
              source,
              data.songBpm,
              rotation.pair.mirrored,
              rotation.pair.startAngle,
              random,
            );
      }
      return {
        rotation,
        full: create(eventsForType(rotation.eventType)),
        resting: create([]),
      };
    });

    const glsRotations: GlsRotationRuntime[] = [];
    for (const environmentGroup of environment.glsRotationGroups) {
      const groups = data.lightRotationEventBoxGroups.filter((group) => group.id === environmentGroup.groupId);
      const expanded = expandGlsEvents<LightRotationEvent, LightTransformEventBox<LightRotationEvent>>(
        groups,
        environmentGroup.count,
        (box) => box.axis,
      );
      for (const entry of environmentGroup.entries) {
        glsRotations.push({
          entry,
          tween: glsRotationTween(
            expanded.filter((event) => event.element === entry.id && event.axis === entry.axis),
            jsonTimeToSongBpmTime,
          ),
          initial: entry.targets.map((target) => ({ target, value: target.quaternion.clone() })),
        });
      }
    }

    const glsTranslations: GlsTranslationRuntime[] = [];
    for (const environmentGroup of environment.glsTranslationGroups) {
      const groups = data.lightTranslationEventBoxGroups.filter((group) => group.id === environmentGroup.groupId);
      const expanded = expandGlsEvents<LightTranslationEvent, LightTransformEventBox<LightTranslationEvent>>(
        groups,
        environmentGroup.count,
        (box) => box.axis,
      );
      for (const entry of environmentGroup.entries) {
        const events = expanded.filter((event) => event.element === entry.id && event.axis === entry.axis);
        const limits = environmentGroup.translationLimits[entry.axis] ?? [0, 0];
        const distributionLimits = environmentGroup.distributionLimits[entry.axis] ?? [0, 0];
        glsTranslations.push({
          entry,
          tween: translationTween(events, jsonTimeToSongBpmTime, limits, distributionLimits, entry.mirrored),
          initial: entry.targets.map((target) => ({ target, value: target.position.clone() })),
        });
      }
    }

    const glsFx: GlsFxRuntime[] = [];
    for (const environmentGroup of environment.glsFxGroups) {
      const groups = data.fxEventBoxGroups.filter((group) => group.id === environmentGroup.groupId);
      const expanded = expandGlsEvents<FloatFxEvent, EventBox<FloatFxEvent>>(groups, environmentGroup.count);
      for (const entry of environmentGroup.entries) {
        const events = expanded.filter((event) => event.element === entry.id);
        glsFx.push({
          targets: entry.targets,
          tween: floatFxTween(events, jsonTimeToSongBpmTime),
          trigger: environmentGroup.trigger,
        });
      }
    }

    this.mode = { kind: 'map', rings, rotations, glsRotations, glsTranslations, glsFx };
  }

  rebuildMenuLightshow(environment: LoadedEnvironment, seed: number) {
    this.mode = { kind: 'menu', environment, seed };
  }

  clear() {
    this.mode = { kind: 'idle' };
  }

  update(beat: number, full: boolean) {
    if (this.mode.kind === 'idle') return;
    if (this.mode.kind === 'menu') {
      this.updateMenuLightshow(beat, this.mode.environment, this.mode.seed);
      return;
    }
    const { rings, rotations, glsRotations, glsTranslations, glsFx } = this.mode;
    const changed = this.changedMatrices;
    changed.clear();
    for (const runtime of rotations) {
      const rotation = runtime.rotation;
      const angle = (full ? runtime.full : runtime.resting)(beat);
      this.rotationAxis.fromArray(rotation.axis).normalize();
      this.rotationQuaternion.setFromAxisAngle(this.rotationAxis, angle * degToRad);
      rotation.target.quaternion.fromArray(rotation.startRotation).multiply(this.rotationQuaternion);
      changed.add(rotation.target);
    }
    for (const runtime of rings) {
      const group = runtime.group;
      const rotationSampler = full ? runtime.fullRotation : runtime.restingRotation;
      if (rotationSampler !== undefined) {
        const ringRotations = rotationSampler(beat);
        group.rings.forEach((ring, index) => {
          ring.target.quaternion.setFromAxisAngle(zAxis, (ringRotations[index] ?? 0) * degToRad);
          changed.add(ring.target);
        });
      }
      const positionSampler = full ? runtime.fullPosition : runtime.restingPosition;
      if (positionSampler !== undefined) {
        const positions = positionSampler(beat);
        group.rings.forEach((ring, index) => {
          ring.target.position.set(
            ring.positionOffset[0],
            ring.positionOffset[1],
            -(positions[index] ?? ring.positionOffset[2]),
          );
          changed.add(ring.target);
        });
      }
    }
    for (const runtime of glsRotations) {
      const firstEventTime = runtime.tween[0]?.time;
      if (!full || firstEventTime === undefined || beat < firstEventTime) {
        for (const { target, value } of runtime.initial) {
          target.quaternion.copy(value);
          changed.add(target);
        }
        continue;
      }
      let angle = sampleGlsRotationTween(runtime.tween, beat);
      if (runtime.entry.mirrored) angle *= -1;
      const axis = runtime.entry.axis;
      this.rotationAxis.set(axis === 0 ? -1 : 0, axis === 1 ? -1 : 0, axis === 2 ? 1 : 0);
      this.rotationQuaternion.setFromAxisAngle(this.rotationAxis, angle * degToRad);
      for (const target of runtime.entry.targets) {
        target.quaternion.copy(this.rotationQuaternion);
        changed.add(target);
      }
    }
    for (const runtime of glsTranslations) {
      const firstEventTime = runtime.tween[0]?.time;
      if (!full || firstEventTime === undefined || beat < firstEventTime) {
        for (const { target, value } of runtime.initial) {
          target.position.copy(value);
          changed.add(target);
        }
        continue;
      }
      const value = sampleGlsFloat(runtime.tween, beat);
      for (const target of runtime.entry.targets) {
        if (runtime.entry.axis === 0) target.position.x = value;
        else if (runtime.entry.axis === 1) target.position.y = value;
        else target.position.z = -value;
        changed.add(target);
      }
    }
    for (const runtime of glsFx) {
      const firstEventTime = runtime.tween[0]?.time;
      // game zeroes non-trigger fx targets at construction, overriding material defaults
      if (!full || (runtime.trigger && (firstEventTime === undefined || beat < firstEventTime))) {
        for (const target of runtime.targets) target.reset();
        continue;
      }
      const value = sampleGlsFloat(runtime.tween, beat);
      for (const target of runtime.targets) target.apply(value);
    }
    for (const target of changed) target.updateMatrix();
  }

  private updateMenuLightshow(beat: number, environment: LoadedEnvironment, seed: number) {
    const changed = this.changedMatrices;
    changed.clear();
    for (const rotation of environment.rotations) {
      const phase = menuLightshowRandom(seed, rotation.seed, 0) * 360;
      const direction = rotation.pair?.mirrored === true || rotation.speedMultiplier < 0 ? -1 : 1;
      const speed = Math.min(Math.max(Math.abs(rotation.speedMultiplier), 0.75), 2) * 3;
      this.rotationAxis.fromArray(rotation.axis).normalize();
      this.rotationQuaternion.setFromAxisAngle(this.rotationAxis, (phase + beat * speed * direction) * degToRad);
      rotation.target.quaternion.fromArray(rotation.startRotation).multiply(this.rotationQuaternion);
      changed.add(rotation.target);
    }
    for (const group of environment.ringGroups) {
      const phase = menuLightshowRandom(seed, group.seed, 1) * Math.PI * 2;
      const centre = (menuLightshowRandom(seed, group.seed, 2) - 0.5) * 24;
      group.rings.forEach((ring, index) => {
        const angle = centre + Math.sin(beat * 0.12 + index * 0.36 + phase) * 16;
        ring.target.quaternion.setFromAxisAngle(zAxis, angle * degToRad);
        changed.add(ring.target);
      });
    }
    for (const target of changed) target.updateMatrix();
  }
}
