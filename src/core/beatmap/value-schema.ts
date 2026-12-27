import { z } from 'zod';

export type BeatSaberJsonValue = null | boolean | number | string | BeatSaberJsonValue[] | BeatSaberJsonObject;

export interface BeatSaberJsonObject {
  [key: string]: BeatSaberJsonValue;
}

export function beatSaberNumber(value: BeatSaberJsonValue | undefined) {
  if (value?.constructor === Number || value?.constructor === Boolean) return Number(value);
  if (value?.constructor === String) {
    const parsed = Number.parseFloat(String(value));
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

export function beatSaberString(value: BeatSaberJsonValue | undefined) {
  return value === undefined || value === null || value instanceof Object ? '' : String(value);
}

export function beatSaberBoolean(value: BeatSaberJsonValue | undefined) {
  return value?.constructor === Number ? Number(value) !== 0 : value === true || value === 'true';
}

export function beatSaberStringArray(value: BeatSaberJsonValue | undefined) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => (entry?.constructor === String ? [String(entry)] : []));
}

export function beatSaberTrack(value: BeatSaberJsonValue | undefined) {
  return value?.constructor === String ? [String(value)] : beatSaberStringArray(value);
}

export const beatSaberNumberSchema = z.transform(beatSaberNumber);

export const beatSaberIntegerSchema = z.transform((value: BeatSaberJsonValue | undefined) =>
  Math.trunc(beatSaberNumber(value)),
);

export const requiredNumberSchema = z.preprocess(
  (value: BeatSaberJsonValue | undefined) => (value === undefined ? undefined : beatSaberNumber(value)),
  z.number(),
);

export const beatSaberStringSchema = z.transform(beatSaberString);

export const beatSaberBooleanSchema = z.transform(beatSaberBoolean);

// JSON.parse establishes this invariant before domain schemas consume the value
export const beatSaberJsonValueSchema = z.custom<BeatSaberJsonValue>();
export const beatSaberJsonTextSchema = z.string().transform((text) => beatSaberJsonValueSchema.parse(JSON.parse(text)));

export const beatSaberJsonObjectSchema = z.custom<BeatSaberJsonObject>(
  (value) => value !== null && Object(value) === value && !Array.isArray(value),
);

export const beatSaberJsonArraySchema = z.custom<BeatSaberJsonValue[]>(Array.isArray);

export const beatSaberStringArraySchema = z.transform(beatSaberStringArray);

export const beatSaberTrackSchema = z.transform(beatSaberTrack);

export const beatSaberVector3Schema = z
  .array(beatSaberJsonValueSchema)
  .min(3)
  .transform(([x, y, z]): [number, number, number] => [beatSaberNumber(x), beatSaberNumber(y), beatSaberNumber(z)]);
