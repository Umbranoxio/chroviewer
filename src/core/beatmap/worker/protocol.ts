import type { decompressScoreSaberReplay } from '../../replay/parse-scoresaber';
import type { MapInfo } from '../info';
import type { DifficultyExtras } from '../parse';
import type { Difficulty } from '../types';

export interface WorkerOperations {
  info: {
    request: { text: string };
    response: MapInfo;
  };
  difficulty: {
    request: { text: string; songBpm: number } & DifficultyExtras;
    response: Difficulty;
  };
  replay: {
    request: { data: ArrayBuffer };
    response: Awaited<ReturnType<typeof decompressScoreSaberReplay>>;
  };
}

export type WorkerOperation = keyof WorkerOperations;

export type WorkerRequest = {
  [Kind in WorkerOperation]: { id: number; kind: Kind } & WorkerOperations[Kind]['request'];
}[WorkerOperation];

export type WorkerSuccess = {
  [Kind in WorkerOperation]: {
    id: number;
    ok: true;
    kind: Kind;
    result: WorkerOperations[Kind]['response'];
  };
}[WorkerOperation];

export type WorkerResponse = WorkerSuccess | { id: number; ok: false; error: string };
