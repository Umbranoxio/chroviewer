import { songBpmTimeToSeconds } from '../beatmap/bpm';
import { NoteType, type Difficulty, type Note } from '../beatmap/types';
import { beatSaberNumberSchema } from '../beatmap/value-schema';
import { cutDirectionEuler, directionalize, LANE_SIZE } from './grid';
import { HeckPlacement } from './heck-placement';

const rowTolerance = 0.001;
const noCutDirection = 9;
const anyCutDirection = 8;

export interface NoteFormation {
  startLineIndex: number;
  startLineLayer: number;
  flipYSide: number;
  rotationDeg: number;
}

export interface FormedNote {
  note: Note;
  cutDirection: number;
  time: number;
  formation: NoteFormation;
}

interface TimelineEntry {
  time: number;
  formed?: FormedNote;
}

export function buildNoteFormation(
  difficulty: Difficulty,
  songBpm: number,
  heck = new HeckPlacement(difficulty),
  modifiers: string[] = [],
) {
  const majorVersion = Number.parseInt(difficulty.version, 10);
  const noArrowModifier = modifiers.includes('NA');
  const formedNotes: FormedNote[] = difficulty.notes.map((note) => {
    const cutDirection = noArrowModifier ? anyCutDirection : note.cutDirection;
    return {
      note,
      cutDirection,
      time: songBpmTimeToSeconds(note.songBpmTime, songBpm),
      formation: {
        startLineIndex: note.posX,
        startLineLayer: note.posY,
        flipYSide: 0,
        rotationDeg: noteRotation(note, majorVersion, cutDirection),
      },
    };
  });
  const movementTimeline: TimelineEntry[] = formedNotes.map((formed) => ({
    time: formed.time,
    formed,
  }));
  for (const slider of [...difficulty.arcs, ...difficulty.chains]) {
    movementTimeline.push({
      time: songBpmTimeToSeconds(slider.songBpmTime, songBpm),
    });
  }

  for (const band of collectTimeBands(movementTimeline, (entry) => entry.time)) {
    applyLayerRanks(
      band.flatMap((entry) => (entry.formed === undefined ? [] : [entry.formed])),
      heck,
    );
  }
  applyWindowRotations(formedNotes, majorVersion, heck);

  const endpoints = sliderEndpointTimes(difficulty, songBpm);
  const colorNotes = formedNotes.filter(
    ({ note, cutDirection }) =>
      (note.type === NoteType.Red || note.type === NoteType.Blue) && cutDirection !== noCutDirection,
  );
  for (const pair of collectTimeBands(colorNotes, (entry) => entry.time)) {
    const first = pair[0];
    const second = pair[1];
    if (
      pair.length !== 2 ||
      first === undefined ||
      second === undefined ||
      first.note.type === second.note.type ||
      isNearSlider(first.time, endpoints)
    ) {
      continue;
    }

    const red = first.note.type === NoteType.Red ? first : second;
    const blue = first.note.type === NoteType.Blue ? first : second;
    if (heck.position(red.note).x <= heck.position(blue.note).x) continue;
    setCrossedStart(red, blue, heck);
    setCrossedStart(blue, red, heck);
  }

  for (const entry of formedNotes) {
    const flip = entry.note.customData?.[majorVersion === 2 ? '_flip' : 'flip'];
    if (!Array.isArray(flip)) continue;
    if (flip[0] != null) {
      entry.formation.startLineIndex = beatSaberNumberSchema.parse(flip[0]) + 2;
    }
    if (flip[1] != null) entry.formation.flipYSide = beatSaberNumberSchema.parse(flip[1]);
  }

  return formedNotes;
}

function noteRotation(note: Note, majorVersion: number, cutDirection: number) {
  if (majorVersion === 2 && note.customData?._cutDirection != null) {
    return beatSaberNumberSchema.parse(note.customData._cutDirection);
  }
  return directionalize(cutDirection, note.angleOffset);
}

function collectTimeBands<T>(items: T[], timeOf: (item: T) => number) {
  const sorted = [...items].sort((left, right) => timeOf(left) - timeOf(right));
  const bands: T[][] = [];
  let anchor = Number.NEGATIVE_INFINITY;

  for (const item of sorted) {
    const time = timeOf(item);
    let band = bands[bands.length - 1];
    if (band === undefined || time > anchor + rowTolerance) {
      band = [];
      bands.push(band);
      anchor = time;
    }
    band.push(item);
  }
  return bands;
}

function applyLayerRanks(entries: FormedNote[], heck: HeckPlacement) {
  const ordered = [...entries].sort((left, right) => {
    const leftPosition = heck.position(left.note);
    const rightPosition = heck.position(right.note);
    return leftPosition.x - rightPosition.x || leftPosition.y - rightPosition.y;
  });
  let column = Number.NaN;
  let rank = 0;

  for (const entry of ordered) {
    const x = heck.position(entry.note).x;
    if (x !== column) {
      column = x;
      rank = 0;
    }
    entry.formation.startLineLayer = rank;
    rank += 1;
  }
}

function applyWindowRotations(formedNotes: FormedNote[], majorVersion: number, heck: HeckPlacement) {
  for (const color of [NoteType.Red, NoteType.Blue]) {
    const colorNotes = formedNotes.filter(({ note }) => !note.customFake && note.type === color);
    for (const pair of collectTimeBands(colorNotes, (entry) => entry.note.jsonTime)) {
      if (pair.length !== 2) continue;
      const first = pair[0];
      const second = pair[1];
      if (first === undefined || second === undefined) continue;

      const firstDirection = first.cutDirection;
      const secondDirection = second.cutDirection;
      const hasPrecisionDirection =
        firstDirection >= 1000 || firstDirection <= -1000 || secondDirection >= 1000 || secondDirection <= -1000;
      const firstCoordinates = first.note.customData?._position ?? first.note.customData?.coordinates;
      const secondCoordinates = second.note.customData?._position ?? second.note.customData?.coordinates;
      if (
        firstDirection !== secondDirection &&
        firstDirection !== 8 &&
        secondDirection !== 8 &&
        !hasPrecisionDirection &&
        !Array.isArray(firstCoordinates) &&
        !Array.isArray(secondCoordinates)
      ) {
        continue;
      }

      const [guide, companion] = firstDirection === 8 ? [second, first] : [first, second];
      const guidePosition = heck.position(guide.note);
      const companionPosition = heck.position(companion.note);
      const lineAngle =
        (Math.atan2(guidePosition.y - companionPosition.y, guidePosition.x - companionPosition.x) * 180) / Math.PI;
      const cutAxisAngle = guide.cutDirection === anyCutDirection ? 90 : cutDirectionEuler(guide.cutDirection) - 90;
      const windowAngle = ((((lineAngle - cutAxisAngle + 90) % 180) + 180) % 180) - 90;

      if (guide.cutDirection === anyCutDirection && companion.cutDirection === anyCutDirection) {
        guide.formation.rotationDeg = windowAngle;
        companion.formation.rotationDeg = windowAngle;
      } else if (Math.abs(windowAngle) <= 40) {
        guide.formation.rotationDeg =
          noteRotation(guide.note, majorVersion, guide.cutDirection) - guide.note.angleOffset + windowAngle;
        const diagonalDot =
          companion.cutDirection === anyCutDirection && (guide.cutDirection < 0 || guide.cutDirection > 3);
        companion.formation.rotationDeg =
          noteRotation(companion.note, majorVersion, companion.cutDirection) -
          companion.note.angleOffset +
          windowAngle +
          (diagonalDot ? 45 : 0);
      }
    }
  }
}

function sliderEndpointTimes(difficulty: Difficulty, songBpm: number) {
  return [...difficulty.arcs, ...difficulty.chains].flatMap((slider) => [
    songBpmTimeToSeconds(slider.songBpmTime, songBpm),
    songBpmTimeToSeconds(slider.tailSongBpmTime, songBpm),
  ]);
}

function isNearSlider(time: number, endpoints: number[]) {
  return endpoints.some((endpoint) => Math.abs(endpoint - time) < rowTolerance);
}

function setCrossedStart(entry: FormedNote, counterpart: FormedNote, heck: HeckPlacement) {
  const position = heck.position(entry.note);
  const counterpartPosition = heck.position(counterpart.note);
  const xDifference = position.x - counterpartPosition.x;
  const yDifference = position.y - counterpartPosition.y;
  const laneSide = xDifference > 0 ? 1 : -1;
  entry.formation.startLineIndex = counterpartPosition.x / LANE_SIZE + 1.5;
  entry.formation.flipYSide = xDifference * yDifference < 0 ? -laneSide : laneSide;
}
