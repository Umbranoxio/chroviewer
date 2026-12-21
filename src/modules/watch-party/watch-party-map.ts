import { difficultyRank, matchesDifficulty } from '../../core/beatmap/info';
import type { WatchPartyMap } from '../live/generated/proto/scoresaber/live/v1/watch_party_pb';
import type { DifficultyRow } from '../viewer/viewer-types';

export function watchPartyMapKey(map: WatchPartyMap) {
  return [map.hash.toLowerCase(), map.characteristic.toLowerCase(), difficultyRank(map.difficulty)].join(':');
}

export function selectAuthoritativeWatchPartyRow(rows: DifficultyRow[], map: WatchPartyMap) {
  const target = { difficulty: difficultyRank(map.difficulty), characteristic: map.characteristic };
  return rows.find(
    (row) =>
      row.difficulty !== undefined && row.infoDifficulty !== undefined && matchesDifficulty(row.infoDifficulty, target),
  );
}
