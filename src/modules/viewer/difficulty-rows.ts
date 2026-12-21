import { difficultyRank, type DifficultyRank } from '../../core/beatmap/info';
import type { DifficultyRow } from './viewer-types';

interface RequestedDifficulty {
  difficulty?: DifficultyRank;
  characteristic?: string;
}

export function selectDifficultyRow(
  rows: DifficultyRow[],
  { difficulty, characteristic }: RequestedDifficulty = {},
): DifficultyRow | undefined {
  const playable = rows.filter((row) => row.difficulty !== undefined && row.infoDifficulty !== undefined);
  const ranked = playable.filter(
    (row) => difficulty === undefined || difficultyRank(row.infoDifficulty?.difficulty ?? '') === difficulty,
  );
  const preferred = (characteristic ?? 'Standard').toLowerCase();
  return (
    ranked.find((row) => row.infoDifficulty?.characteristic.toLowerCase() === preferred) ??
    (characteristic === undefined ? ranked[0] : undefined) ??
    playable[0]
  );
}
