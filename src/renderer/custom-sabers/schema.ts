import { Result } from 'better-result';
import { z } from 'zod';

const vector2 = z.tuple([z.number(), z.number()]);
const vector3 = z.tuple([z.number(), z.number(), z.number()]);
const vector4 = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const index = z.number().int().nonnegative();
const floatArray = z.string().transform((data, context) => new Float32Array(decodeBase64(data, context)));
const indexArray = z.string().transform((data, context) => new Uint32Array(decodeBase64(data, context)));

const trailSchema = z.object({
  start: index,
  end: index,
  material: index,
  duration: z.number().min(0).max(4),
  customColor: z.boolean(),
  color: vector4,
  multiplier: vector4,
});

const curve = z.array(z.number()).length(33);
const curveRange = z.tuple([curve, curve]);
const axisCurves = z.tuple([curveRange, curveRange, curveRange]);

const particleSchema = z.object({
  node: index,
  material: index.nullable(),
  mesh: index.nullable(),
  trail: z
    .object({
      material: index,
      lifetime: vector2,
      ratio: z.number(),
      sizeAffectsWidth: z.boolean(),
      inheritColor: z.boolean(),
      widths: z.array(z.number()).length(17),
      colors: z.array(vector4).length(17),
      lifeColors: z.array(vector4).length(17),
    })
    .nullable(),
  scaling: z.number(),
  worldSpace: z.boolean(),
  playbackSpeed: z.number(),
  duration: z.number().positive(),
  loop: z.boolean(),
  autoPlay: z.boolean(),
  prewarm: z.boolean(),
  delay: z.number(),
  rate: z.number().min(0).max(200),
  distanceRate: z.number().min(0).max(200),
  limit: z.number().int().min(0).max(128),
  bursts: z.array(z.object({ time: z.number(), count: z.number().int().min(0).max(128) })).max(128),
  lifetime: vector2,
  speed: vector2,
  size: vector2,
  sizeY: vector2,
  rotation: vector2,
  spin: curveRange.nullable(),
  gravity: z.number(),
  travel: curve,
  orbit: axisCurves.nullable(),
  radial: z.tuple([curveRange]).nullable(),
  velocity: axisCurves.nullable(),
  worldVelocity: z.boolean(),
  force: axisCurves.nullable(),
  worldForce: z.boolean(),
  noise: z.object({ strength: vector3, frequency: z.number() }).nullable(),
  emitter: z.object({
    type: z.number(),
    radius: z.number(),
    thickness: z.number(),
    donutRadius: z.number(),
    angle: z.number(),
    arc: z.number(),
    length: z.number(),
    randomDirection: z.number(),
    sphericalDirection: z.number(),
    position: vector3,
    rotation: vector4,
    scale: vector3,
  }),
  sheet: z
    .object({
      tiles: vector2,
      row: z.number().nullable(),
      cycles: z.number(),
      start: vector2,
      frames: z.array(vector2).length(33),
    })
    .nullable(),
  mode: z.number(),
  alignment: z.number(),
  lengthScale: z.number(),
  velocityScale: z.number(),
  startColors: z.array(vector4).min(1).max(17),
  startColorOverTime: z.boolean(),
  colors: z.array(vector4).length(33),
  sizes: z.array(vector2).length(33),
});

const eventName = z.enum(['slice', 'comboBreak', 'multiplierUp']);
const eventSchema = z.discriminatedUnion('action', [
  z.object({ on: eventName, action: z.literal('show'), node: index, visible: z.boolean() }),
  z.object({ on: eventName, action: z.literal('emit'), particle: index, count: z.number().int().min(0).max(128) }),
  z.object({ on: eventName, action: z.enum(['play', 'stop']), particle: index }),
  z.object({ on: eventName, action: z.literal('trigger'), animators: z.array(index), trigger: z.string() }),
]);
const trackWidths = { position: 3, quaternion: 4, scale: 3, euler: 3, active: 1, material: 1 };

export const convertedSaberSchema = z
  .object({
    version: z.literal(5),
    name: z.string().max(512),
    author: z.string().max(512),
    warnings: z.array(z.string().max(1024)).max(256),
    particles: z.array(particleSchema).max(64),
    clips: z.array(
      z.object({
        name: z.string(),
        duration: z.number().positive(),
        loop: z.boolean(),
        tracks: z.array(
          z.object({
            node: index,
            property: z.enum(['position', 'quaternion', 'scale', 'euler', 'active', 'material']),
            name: z.string().optional(),
            channel: z.number().int().min(0).max(3).nullable().optional(),
            times: z.array(z.number()).min(1).max(18001),
            values: z.array(z.number()).max(72004),
          }),
        ),
      }),
    ),
    animators: z.array(
      z.object({
        start: index,
        states: z.array(
          z.object({
            clip: index.nullable(),
            speed: z.number().nonnegative(),
            transitions: z.array(
              z.object({ to: index, trigger: z.string().nullable(), exitTime: z.number().nonnegative().nullable() }),
            ),
          }),
        ),
      }),
    ),
    events: z.tuple([z.array(eventSchema), z.array(eventSchema)]),
    extras: z.array(index).max(8),
    roots: z.tuple([index, index]),
    nodes: z.array(
      z.object({
        name: z.string(),
        parent: index.nullable(),
        position: vector3,
        rotation: vector4,
        scale: vector3,
        visible: z.boolean(),
        mesh: index.nullable(),
        materials: z.array(index),
      }),
    ),
    meshes: z.array(
      z.object({
        attributes: z.object({
          position: floatArray,
          normal: floatArray.optional(),
          color: floatArray.optional(),
          uv: floatArray.optional(),
          uv1: floatArray.optional(),
          tangent: floatArray.optional(),
        }),
        submeshes: z.array(indexArray),
      }),
    ),
    materials: z.array(
      z.object({
        name: z.string(),
        shader: z.string(),
        program: index.nullable(),
        floats: z.record(z.string(), z.number()),
        vectors: z.record(z.string(), vector4),
        textures: z.record(
          z.string(),
          z.object({
            image: index.nullable(),
            scale: vector2,
            offset: vector2,
            fallback: z.enum(['white', 'black', 'gray', 'bump', 'clear']),
          }),
        ),
        state: z.object({
          cull: z.number(),
          zWrite: z.number(),
          zTest: z.number(),
          src: z.number(),
          dst: z.number(),
          srcAlpha: z.number(),
          dstAlpha: z.number(),
          colorMask: z.number(),
          stencilComp: z.number(),
          stencilPass: z.number(),
          stencilFail: z.number(),
          stencilZFail: z.number(),
          stencilRef: z.number(),
          stencilRead: z.number(),
          stencilWrite: z.number(),
        }),
        queue: z.number(),
        grab: z.array(z.string()),
        customColor: z.boolean(),
      }),
    ),
    programs: z.array(z.object({ vertex: z.string(), fragment: z.string() })),
    textures: z.array(
      z.discriminatedUnion('kind', [
        z.object({
          kind: z.literal('image'),
          data: z.union([
            z.string().startsWith('data:image/png;base64,'),
            z.array(z.string().startsWith('data:image/png;base64,')).length(6),
          ]),
          srgb: z.boolean(),
          wrap: vector2,
        }),
        z.object({
          kind: z.literal('video'),
          data: z.string().startsWith('data:image/jpeg;base64,'),
          columns: z.number().int().min(1).max(16),
          count: z.number().int().min(1).max(240),
          size: vector2,
          duration: z.number().nonnegative(),
          wrap: vector2,
        }),
        z.object({
          kind: z.literal('camera'),
          node: index.nullable(),
          near: z.number().positive(),
          far: z.number().positive(),
          fov: z.number().positive(),
          orthographicSize: z.number().positive().nullable(),
          clearColor: vector4,
          size: vector2,
          wrap: vector2,
        }),
      ]),
    ),
    trails: z.tuple([z.array(trailSchema).max(16), z.array(trailSchema).max(16)]),
  })
  .superRefine((asset, context) => {
    const invalid =
      asset.nodes.length > 4096 ||
      asset.meshes.length > 2048 ||
      asset.materials.length > 512 ||
      asset.programs.length > 256 ||
      asset.clips.some((clip) =>
        clip.tracks.some(
          (track) =>
            track.node >= asset.nodes.length ||
            track.values.length !== track.times.length * trackWidths[track.property] ||
            (track.property === 'material' && track.name === undefined) ||
            track.times.some((time, index) => index > 0 && time <= (track.times[index - 1] ?? 0)),
        ),
      ) ||
      asset.animators.some(
        ({ start, states }) =>
          start >= states.length ||
          states.some(
            (state) =>
              (state.clip ?? 0) >= Math.max(asset.clips.length, 1) ||
              (state.clip !== null && asset.clips.length === 0) ||
              state.transitions.some(({ to }) => to >= states.length),
          ),
      ) ||
      asset.events
        .flat()
        .some(
          (event) =>
            (event.action === 'show' && event.node >= asset.nodes.length) ||
            (event.action === 'trigger' && event.animators.some((animator) => animator >= asset.animators.length)) ||
            ('particle' in event && event.particle >= asset.particles.length),
        ) ||
      asset.extras.some((i) => i >= asset.nodes.length) ||
      asset.textures.some((texture) => texture.kind === 'camera' && (texture.node ?? 0) >= asset.nodes.length) ||
      asset.particles.some(
        (p) =>
          p.node >= asset.nodes.length ||
          (p.material ?? 0) >= asset.materials.length ||
          (p.mesh !== null && p.mesh >= asset.meshes.length) ||
          (p.trail?.material ?? 0) >= asset.materials.length ||
          p.lifetime[0] <= 0 ||
          p.lifetime[1] < p.lifetime[0],
      ) ||
      asset.roots.some((i) => i >= asset.nodes.length) ||
      asset.nodes.some(
        (n, i) =>
          (n.parent !== null && n.parent >= i) ||
          (n.mesh !== null && n.mesh >= asset.meshes.length) ||
          n.materials.some((m) => m >= asset.materials.length),
      ) ||
      asset.materials.some(
        (m) =>
          (m.program !== null && m.program >= asset.programs.length) ||
          Object.values(m.textures).some((t) => t.image !== null && t.image >= asset.textures.length),
      ) ||
      asset.trails
        .flat()
        .some(
          (t) => t.start >= asset.nodes.length || t.end >= asset.nodes.length || t.material >= asset.materials.length,
        ) ||
      asset.meshes.some(
        (m) =>
          m.attributes.position.length % 3 !== 0 ||
          m.attributes.position.length > 4_500_000 ||
          Object.entries(m.attributes).some(
            ([key, values]) =>
              values.length !==
              (m.attributes.position.length / 3) *
                (key === 'uv' || key === 'uv1' ? 2 : key === 'color' || key === 'tangent' ? 4 : 3),
          ) ||
          m.submeshes.some((s) => s.length % 3 !== 0 || s.some((i) => i >= m.attributes.position.length / 3)),
      );
    if (invalid) context.addIssue({ code: 'custom', message: 'Invalid saber geometry or hierarchy references' });
  });

export type ConvertedSaber = z.infer<typeof convertedSaberSchema>;

function decodeBase64(data: string, context: z.RefinementCtx) {
  const binary = Result.try(() => atob(data)).unwrapOr('');
  if (binary.length % 4 !== 0 || (data !== '' && binary === '')) {
    context.addIssue({ code: 'custom', message: 'Invalid saber geometry encoding' });
    return new ArrayBuffer(0);
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
