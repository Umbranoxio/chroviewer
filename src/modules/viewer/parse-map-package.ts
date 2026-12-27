import {
  colorSchemeForDifficulty,
  difficultyName,
  environmentNameForDifficulty,
  matchesDifficulty,
  usesLegacyNoodleV2Semantics,
} from '../../core/beatmap/info';
import type { Difficulty } from '../../core/beatmap/types';
import type { BeatmapParser } from '../../core/beatmap/worker/client';
import { prepareSongAudio } from '../../core/clock/song-clock';
import { convertLegacyScoreSaberReplay } from '../../core/replay/legacy-scoresaber';
import type { Replay } from '../../core/replay/types';
import { resolveEnvironmentId } from '../../renderer/environment/environment-catalog';
import { SourceError } from '../../sources/source-error';
import type { MapSourceFile } from '../../sources/source-types';
import { selectDifficultyRow } from './difficulty-rows';
import type { ViewerSearch } from './viewer-search';
import type { DifficultyRow } from './viewer-types';

export async function parseMapPackage(
  files: MapSourceFile[],
  parser: Pick<BeatmapParser, 'parseInfo' | 'parseDifficulty'>,
  replay: Replay | null,
  requested?: Pick<ViewerSearch, 'difficulty' | 'characteristic'>,
) {
  const textFiles = new Map<string, MapSourceFile>();
  for (const file of files) {
    if (/\.(dat|json)$/i.test(file.name)) textFiles.set(file.name.toLowerCase(), file);
  }
  const infoFile = textFiles.get('info.dat');
  if (infoFile === undefined) {
    throw new SourceError({
      message: 'drop an Info.dat together with its difficulty .dat files',
      source: 'local',
      operation: 'find-map-info',
    });
  }
  const info = await parser.parseInfo(await infoFile.text());
  const difficulties = info.difficultySets.flatMap((set) => set.difficulties);
  const legacyNoodleV2 = usesLegacyNoodleV2Semantics(info) || undefined;
  const mapMeta = {
    title: info.songName,
    subtitle: info.songSubName,
    author: info.songAuthorName,
    mapper: info.levelAuthorName || [...new Set(difficulties.flatMap((difficulty) => difficulty.mappers))].join(', '),
  };

  const hasPlayableReplayDifficulty =
    replay !== null &&
    difficulties.some(
      (difficulty) =>
        matchesDifficulty(difficulty, replay.metadata) && textFiles.has(difficulty.beatmapFilename.toLowerCase()),
    );

  const rows = difficulties.map((infoDifficulty): DifficultyRow => {
    const label = infoDifficulty.customLabel.trim() || difficultyName(infoDifficulty.difficulty);
    const key = `${infoDifficulty.characteristic}/${infoDifficulty.difficulty}/${infoDifficulty.beatmapFilename}`;
    const replayMatch = replay !== null && matchesDifficulty(infoDifficulty, replay.metadata);
    if (hasPlayableReplayDifficulty && !replayMatch) return { key, label, infoDifficulty, replayMatch };
    const file = textFiles.get(infoDifficulty.beatmapFilename.toLowerCase());
    if (file === undefined) return { key, label };
    let parsed: Promise<Difficulty> | undefined;
    const parse = async () => {
      const [text, lightshowText, audioDataText, bookmarkText] = await Promise.all([
        file.text(),
        textFiles.get(infoDifficulty.lightshowFilename.toLowerCase())?.text(),
        textFiles.get(info.audioDataFilename.toLowerCase())?.text(),
        textFiles.get(infoDifficulty.bookmarkFilename.toLowerCase())?.text(),
      ]);
      const difficulty = await parser.parseDifficulty(text, info.beatsPerMinute, {
        lightshowText,
        audioDataText,
        bookmarkText,
      });
      if (replayMatch) convertLegacyScoreSaberReplay(replay, difficulty, info.beatsPerMinute);
      return difficulty;
    };
    return {
      key,
      label,
      difficulty: { load: () => (parsed ??= parse()) },
      infoDifficulty,
      environmentId: resolveEnvironmentId(environmentNameForDifficulty(info, infoDifficulty)),
      replayEnvironmentId:
        replayMatch && replay.metadata.environment !== ''
          ? resolveEnvironmentId(replay.metadata.environment)
          : undefined,
      colorScheme: colorSchemeForDifficulty(info, infoDifficulty),
      replayMatch,
      legacyNoodleV2Semantics: legacyNoodleV2,
    };
  });

  const coverName = info.coverImageFilename.toLowerCase();
  const audioName = info.songFilename.toLowerCase();
  const coverFile = coverName === '' ? undefined : files.find((file) => file.name.toLowerCase() === coverName);
  const audioFile = files.find((file) => file.name.toLowerCase() === audioName);
  const initial = selectDifficultyRow(rows, requested);
  const difficulty = initial?.difficulty;
  const [audioData, cover, parsed] = await Promise.all([
    audioFile?.arrayBuffer?.().then(prepareSongAudio) ?? null,
    coverFile?.arrayBuffer?.().then((data) => ({ data, type: coverMimeType(coverName) })) ?? null,
    difficulty && 'load' in difficulty ? difficulty.load() : difficulty,
  ]);
  if (initial !== undefined) initial.difficulty = parsed;
  return { mapMeta, songBpm: info.beatsPerMinute, rows, cover, audioData };
}

function coverMimeType(name: string) {
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  return '';
}
