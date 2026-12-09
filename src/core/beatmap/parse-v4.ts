import { z } from 'zod';

import { parseV3ChromaEnvironment } from '../chroma-environment';
import { parseNoodleBeatmap } from '../noodle-data';
import { loadV4Gls } from './parse-gls';
import { createDifficulty, NoteType, sortByJsonTime, type Difficulty } from './types';
import {
  beatSaberIntegerSchema as integerSchema,
  type BeatSaberJsonValue,
  beatSaberJsonObjectSchema as customDataSchema,
  beatSaberNumberSchema as numberSchema,
  beatSaberStringSchema,
} from './value-schema';
const noteDataSchema = z.object({
  x: integerSchema,
  y: integerSchema,
  c: integerSchema,
  d: integerSchema,
  a: integerSchema,
});
const bombDataSchema = z.object({ x: integerSchema, y: integerSchema });
const obstacleDataSchema = z.object({
  x: integerSchema,
  y: integerSchema,
  d: numberSchema,
  w: integerSchema,
  h: integerSchema,
});
const arcDataSchema = z.object({ m: numberSchema, tm: numberSchema, a: integerSchema });
const chainDataSchema = z.object({ tx: integerSchema, ty: integerSchema, c: integerSchema, s: numberSchema });
const njsEventDataSchema = z.object({ p: integerSchema, e: integerSchema, d: numberSchema });
const rotationDataSchema = z.object({ t: integerSchema, r: numberSchema });
const beatAndIndexSchema = z.object({ b: numberSchema, i: integerSchema });
const v4DifficultySchema = z
  .looseObject({
    version: beatSaberStringSchema,
    colorNotesData: z.array(noteDataSchema).catch([]),
    bombNotesData: z.array(bombDataSchema).catch([]),
    obstaclesData: z.array(obstacleDataSchema).catch([]),
    arcsData: z.array(arcDataSchema).catch([]),
    chainsData: z.array(chainDataSchema).catch([]),
    njsEventData: z.array(njsEventDataSchema).catch([]),
    spawnRotationsData: z.array(rotationDataSchema).catch([]),
    customData: customDataSchema.optional().catch(undefined),
    colorNotes: z.array(beatAndIndexSchema.extend({ r: integerSchema })).catch([]),
    bombNotes: z.array(beatAndIndexSchema.extend({ r: integerSchema })).catch([]),
    obstacles: z.array(beatAndIndexSchema.extend({ r: numberSchema })).catch([]),
    arcs: z
      .array(
        z.object({
          hb: numberSchema,
          hi: integerSchema,
          ti: integerSchema,
          ai: integerSchema,
          hr: integerSchema,
          tb: numberSchema,
          tr: integerSchema,
        }),
      )
      .catch([]),
    chains: z
      .array(
        z.object({
          hb: numberSchema,
          i: integerSchema,
          ci: integerSchema,
          hr: integerSchema,
          tb: numberSchema,
          tr: integerSchema,
        }),
      )
      .catch([]),
    njsEvents: z.array(beatAndIndexSchema).catch([]),
    spawnRotations: z.array(beatAndIndexSchema).catch([]),
  })
  .catch({
    version: '',
    colorNotesData: [],
    bombNotesData: [],
    obstaclesData: [],
    arcsData: [],
    chainsData: [],
    njsEventData: [],
    spawnRotationsData: [],
    colorNotes: [],
    bombNotes: [],
    obstacles: [],
    arcs: [],
    chains: [],
    njsEvents: [],
    spawnRotations: [],
    customData: undefined,
  });
const v4LightshowSchema = z
  .looseObject({
    basicEventsData: z.array(z.object({ t: integerSchema, i: integerSchema, f: numberSchema })).catch([]),
    colorBoostEventsData: z.array(z.object({ b: integerSchema })).catch([]),
    basicEvents: z.array(beatAndIndexSchema).catch([]),
    colorBoostEvents: z.array(beatAndIndexSchema).catch([]),
  })
  .catch({ basicEventsData: [], colorBoostEventsData: [], basicEvents: [], colorBoostEvents: [] });
const v4BookmarksSchema = z
  .object({
    color: beatSaberStringSchema.catch(''),
    bookmarks: z
      .array(
        z.object({
          beat: numberSchema,
          text: beatSaberStringSchema.catch(''),
          label: beatSaberStringSchema.optional(),
        }),
      )
      .catch([]),
  })
  .catch({ color: '', bookmarks: [] });

export function parseV4Difficulty(input: BeatSaberJsonValue): Difficulty {
  const root = v4DifficultySchema.parse(input);
  const version = root.version;
  const difficulty = createDifficulty(version === '' ? '4.1.0' : version);
  if (root.customData !== undefined) {
    const customData = parseV3ChromaEnvironment(root.customData);
    difficulty.chromaEnvironment = customData.chromaEnvironment;
    difficulty.noodle = parseNoodleBeatmap(customData, 3);
  }

  for (const node of root.colorNotes) {
    const data = at(root.colorNotesData, node.i, 'note');
    difficulty.notes.push({
      jsonTime: node.b,
      songBpmTime: 0,
      posX: data.x,
      posY: data.y,
      type: data.c,
      cutDirection: data.d,
      angleOffset: data.a,
      rotation: node.r,
      customFake: false,
    });
  }

  for (const node of root.bombNotes) {
    const data = at(root.bombNotesData, node.i, 'bomb');
    difficulty.notes.push({
      jsonTime: node.b,
      songBpmTime: 0,
      posX: data.x,
      posY: data.y,
      type: NoteType.Bomb,
      cutDirection: 0,
      angleOffset: 0,
      rotation: node.r,
      customFake: false,
    });
  }

  for (const node of root.obstacles) {
    const data = at(root.obstaclesData, node.i, 'obstacle');
    difficulty.obstacles.push({
      jsonTime: node.b,
      songBpmTime: 0,
      rotation: node.r,
      posX: data.x,
      posY: data.y,
      type: data.y >= 2 ? 1 : 0,
      duration: data.d,
      durationSongBpmTime: 0,
      width: data.w,
      height: data.h,
      customFake: false,
    });
  }

  for (const node of root.arcs) {
    const head = at(root.colorNotesData, node.hi, 'arc head');
    const tail = at(root.colorNotesData, node.ti, 'arc tail');
    const data = at(root.arcsData, node.ai, 'arc');
    difficulty.arcs.push({
      jsonTime: node.hb,
      songBpmTime: 0,
      color: head.c,
      posX: head.x,
      posY: head.y,
      cutDirection: head.d,
      angleOffset: head.a,
      rotation: node.hr,
      headControlPointLengthMultiplier: data.m,
      tailJsonTime: node.tb,
      tailSongBpmTime: 0,
      tailPosX: tail.x,
      tailPosY: tail.y,
      tailCutDirection: tail.d,
      tailControlPointLengthMultiplier: data.tm,
      tailRotation: node.tr,
      midAnchorMode: data.a,
    });
  }

  for (const node of root.chains) {
    const head = at(root.colorNotesData, node.i, 'chain head');
    const data = at(root.chainsData, node.ci, 'chain');
    difficulty.chains.push({
      jsonTime: node.hb,
      songBpmTime: 0,
      color: head.c,
      posX: head.x,
      posY: head.y,
      cutDirection: head.d,
      angleOffset: head.a,
      rotation: node.hr,
      tailJsonTime: node.tb,
      tailSongBpmTime: 0,
      tailPosX: data.tx,
      tailPosY: data.ty,
      tailRotation: node.tr,
      sliceCount: data.c,
      squish: data.s,
      customFake: false,
    });
  }

  for (const node of root.njsEvents) {
    const data = at(root.njsEventData, node.i, 'njs event');
    difficulty.njsEvents.push({
      jsonTime: node.b,
      songBpmTime: 0,
      usePrevious: data.p,
      easing: data.e,
      relativeNjs: data.d,
    });
  }

  for (const node of root.spawnRotations) {
    const data = at(root.spawnRotationsData, node.i, 'spawn rotation');
    difficulty.rotationEvents.push({
      jsonTime: node.b,
      songBpmTime: 0,
      executionTime: Math.min(Math.max(data.t, 0), 1),
      rotation: data.r,
    });
  }

  sortByJsonTime(difficulty.notes);
  sortByJsonTime(difficulty.events);
  sortByJsonTime(difficulty.obstacles);
  sortByJsonTime(difficulty.chains);
  sortByJsonTime(difficulty.arcs);
  sortByJsonTime(difficulty.njsEvents);

  return difficulty;
}

export function loadV4Bookmarks(input: BeatSaberJsonValue, difficulty: Difficulty) {
  const root = v4BookmarksSchema.parse(input);
  const hex = root.color.replace(/^#/, '');
  const color: [number, number, number, number] = /^[0-9a-f]{6}$/i.test(hex)
    ? [
        Number.parseInt(hex.slice(0, 2), 16) / 255,
        Number.parseInt(hex.slice(2, 4), 16) / 255,
        Number.parseInt(hex.slice(4, 6), 16) / 255,
        1,
      ]
    : [0, 1, 1, 1];
  for (const bookmark of root.bookmarks) {
    difficulty.bookmarks.push({
      jsonTime: bookmark.beat,
      songBpmTime: 0,
      name: bookmark.text === '' ? (bookmark.label ?? '') : bookmark.text,
      color,
    });
  }
}

export function loadV4Lightshow(input: BeatSaberJsonValue, difficulty: Difficulty): void {
  const root = v4LightshowSchema.parse(input);

  for (const node of root.basicEvents) {
    const data = at(root.basicEventsData, node.i, 'basic event');
    difficulty.events.push({
      jsonTime: node.b,
      songBpmTime: 0,
      type: data.t,
      value: data.i,
      floatValue: data.f,
    });
  }

  for (const node of root.colorBoostEvents) {
    const data = at(root.colorBoostEventsData, node.i, 'color boost event');
    difficulty.events.push({
      jsonTime: node.b,
      songBpmTime: 0,
      type: 5,
      value: data.b,
      floatValue: 0,
    });
  }

  loadV4Gls(input, difficulty);

  sortByJsonTime(difficulty.events);
  sortByJsonTime(difficulty.lightColorEventBoxGroups);
  sortByJsonTime(difficulty.lightRotationEventBoxGroups);
  sortByJsonTime(difficulty.lightTranslationEventBoxGroups);
  sortByJsonTime(difficulty.fxEventBoxGroups);
}

function at<T>(list: T[], index: number, name: string): T {
  const item = list[index];
  if (item === undefined) throw new Error(`missing ${name} common data at index ${String(index)}`);
  return item;
}
