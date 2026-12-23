import { Euler, Quaternion, Vector3, Vector4, type Object3D, type RawShaderMaterial } from 'three';

import type { ConvertedSaber } from './schema';

type Clip = ConvertedSaber['clips'][number];
type Track = Clip['tracks'][number];
type Machine = ConvertedSaber['animators'][number];

interface Segment {
  start: number;
  state: number;
}

interface Binding {
  apply: (from: number, to: number, amount: number) => void;
  times: readonly number[];
}

export interface SaberEvents {
  slice: readonly number[];
  comboBreak: readonly number[];
  multiplierUp: readonly number[];
}

const maxSegments = 10_000;

export function createSaberAnimation(
  asset: ConvertedSaber,
  side: 0 | 1,
  nodes: ReadonlyMap<number, Object3D>,
  materials: ReadonlyMap<number, RawShaderMaterial[]>,
) {
  const resets = new Map<string, { capture: () => () => void; restore: () => void }>();
  const clips = asset.clips.map((clip) => ({ ...clip, bindings: clip.tracks.flatMap(bindTrack) }));
  const machines = asset.animators
    .map((machine, index) => ({ machine, index }))
    .filter(({ machine }) =>
      machine.states.some(({ clip }) => clip !== null && (clips[clip]?.bindings.length ?? 0) > 0),
    );
  let timelines = machines.map(({ machine }) => createTimeline(machine, asset.clips, new Map()));
  let toggles: { node: Object3D; times: readonly number[]; visible: boolean }[] = [];
  for (const event of asset.events[side]) {
    const node = event.action === 'show' ? nodes.get(event.node) : undefined;
    if (node !== undefined) registerVisibility(node);
  }

  function registerReset(key: string, capture: () => () => void) {
    if (!resets.has(key)) resets.set(key, { capture, restore: capture() });
  }

  function registerVisibility(node: Object3D) {
    registerReset(`${node.uuid}.active`, () => {
      const { visible } = node;
      return () => {
        node.visible = visible;
      };
    });
  }

  function registerVectorReset(key: string, value: Vector3 | Quaternion | Vector4) {
    registerReset(key, () => {
      const initial = value.toArray();
      return () => {
        value.fromArray(initial);
      };
    });
  }

  function bindTrack(track: Track): Binding[] {
    const node = nodes.get(track.node);
    if (node === undefined) return [];
    const { times, values } = track;
    const value = (key: number) => values[key] ?? 0;
    if (track.property === 'position' || track.property === 'scale') {
      const target = node[track.property];
      registerVectorReset(`${node.uuid}.${track.property}`, target);
      const next = new Vector3();
      return [
        {
          times,
          apply(from, to, amount) {
            target.fromArray(values, from * 3).lerp(next.fromArray(values, to * 3), amount);
          },
        },
      ];
    }
    if (track.property === 'quaternion' || track.property === 'euler') {
      registerVectorReset(`${node.uuid}.quaternion`, node.quaternion);
      const rotations = track.property === 'quaternion' ? values : eulerRotations(values);
      const next = new Quaternion();
      return [
        {
          times,
          apply(from, to, amount) {
            node.quaternion.fromArray(rotations, from * 4).slerp(next.fromArray(rotations, to * 4), amount);
          },
        },
      ];
    }
    if (track.property === 'active') {
      registerVisibility(node);
      return [
        {
          times,
          apply(from) {
            node.visible = value(from) >= 0.5;
          },
        },
      ];
    }
    return (materials.get(track.node) ?? []).flatMap((material) => {
      const uniform = material.uniforms[track.name ?? ''];
      if (uniform === undefined) return [];
      const { channel } = track;
      const key = `${material.uuid}.${track.name ?? ''}`;
      if (uniform.value instanceof Vector4) {
        if (channel === null || channel === undefined) return [];
        const vector = uniform.value;
        registerVectorReset(key, vector);
        return [
          {
            times,
            apply(from, to, amount) {
              vector.setComponent(channel, value(from) + (value(to) - value(from)) * amount);
            },
          },
        ];
      }
      registerReset(key, () => {
        const initial: unknown = uniform.value;
        return () => {
          uniform.value = initial;
        };
      });
      return [
        {
          times,
          apply(from, to, amount) {
            uniform.value = value(from) + (value(to) - value(from)) * amount;
          },
        },
      ];
    });
  }

  function restore() {
    for (const reset of resets.values()) reset.restore();
  }

  return {
    setEvents(events: SaberEvents) {
      toggles = asset.events[side].flatMap((event) => {
        const node = event.action === 'show' ? nodes.get(event.node) : undefined;
        return event.action === 'show' && node !== undefined
          ? [{ node, times: events[event.on], visible: event.visible }]
          : [];
      });
      timelines = machines.map(({ machine, index }) => {
        const triggers = new Map<string, number[]>();
        for (const event of asset.events[side]) {
          if (event.action !== 'trigger' || !event.animators.includes(index)) continue;
          triggers.set(
            event.trigger,
            [...(triggers.get(event.trigger) ?? []), ...events[event.on]].sort((a, b) => a - b),
          );
        }
        return createTimeline(machine, asset.clips, triggers);
      });
    },
    recolor(apply: () => void) {
      restore();
      apply();
      for (const reset of resets.values()) reset.restore = reset.capture();
    },
    update(seconds: number) {
      restore();
      const latest = new Map<Object3D, number>();
      for (const { node, times, visible } of toggles) {
        const time = times[countUntil(times, seconds) - 1];
        if (time === undefined || time < (latest.get(node) ?? Number.NEGATIVE_INFINITY)) continue;
        latest.set(node, time);
        node.visible = visible;
      }
      for (const timeline of timelines) {
        const { clip: index, elapsed } = timeline(seconds);
        const clip = index === null ? undefined : clips[index];
        if (clip === undefined) continue;
        const time = clip.loop ? elapsed % clip.duration : Math.min(elapsed, clip.duration);
        for (const { times, apply } of clip.bindings) {
          const to = Math.min(countUntil(times, time), times.length - 1);
          const from = Math.max(to - 1, 0);
          const start = times[from] ?? 0;
          const span = (times[to] ?? start) - start;
          apply(from, to, span === 0 ? 0 : Math.min(Math.max((time - start) / span, 0), 1));
        }
      }
    },
  };
}

function createTimeline(machine: Machine, clips: readonly Clip[], triggers: ReadonlyMap<string, readonly number[]>) {
  const segments: Segment[] = [{ start: 0, state: machine.start }];
  const consumed = new Map<string, number>();
  let finished = false;

  function stateLength(state: Machine['states'][number]) {
    const clip = state.clip === null ? undefined : clips[state.clip];
    return state.speed === 0 ? Number.POSITIVE_INFINITY : (clip?.duration ?? 1) / state.speed;
  }

  function extend(segment: Segment) {
    const state = machine.states[segment.state];
    if (state === undefined) return undefined;
    const length = stateLength(state);
    let next: (Segment & { trigger: string | null }) | undefined;
    for (const { to, trigger, exitTime } of state.transitions) {
      let start = segment.start;
      if (trigger !== null) {
        const times = triggers.get(trigger) ?? [];
        const fired = times[consumed.get(trigger) ?? 0];
        if (fired === undefined) continue;
        start = Math.max(start, fired);
      }
      if (exitTime !== null) {
        const exit = segment.start + exitTime * length;
        start = exit + Math.max(Math.ceil((start - exit) / length), 0) * length;
      }
      if (Number.isFinite(start) && (next === undefined || start < next.start)) next = { start, state: to, trigger };
    }
    if (next !== undefined && next.trigger !== null) {
      consumed.set(next.trigger, countUntil(triggers.get(next.trigger) ?? [], next.start));
    }
    return next;
  }

  return (seconds: number) => {
    let last = segments.at(-1);
    while (!finished && last !== undefined && last.start <= seconds) {
      const next = extend(last);
      if (next === undefined || segments.length >= maxSegments) {
        finished = true;
        break;
      }
      segments.push(next);
      last = next;
    }
    let index = segments.length - 1;
    while (index > 0 && (segments[index]?.start ?? 0) > seconds) index--;
    const segment = segments[index] ?? { start: 0, state: machine.start };
    const state = machine.states[segment.state];
    return { clip: state?.clip ?? null, elapsed: Math.max(seconds - segment.start, 0) * (state?.speed ?? 0) };
  };
}

export function countUntil(times: readonly number[], time: number) {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((times[middle] ?? 0) <= time) low = middle + 1;
    else high = middle;
  }
  return low;
}

function eulerRotations(values: readonly number[]) {
  const rotations: number[] = [];
  const euler = new Euler(0, 0, 0, 'ZXY');
  const quaternion = new Quaternion();
  const radians = Math.PI / 180;
  for (let i = 0; i < values.length; i += 3) {
    euler.set((values[i] ?? 0) * radians, (values[i + 1] ?? 0) * radians, (values[i + 2] ?? 0) * radians);
    quaternion.setFromEuler(euler).toArray(rotations, rotations.length);
  }
  return rotations;
}
