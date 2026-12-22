import { Result } from 'better-result';
import * as z from 'zod/mini';

const aspectSchema = z.enum(['16:9', '1:1', '9:16']);
const mp4QualitySchema = z.enum(['fit', 'low', 'medium', 'high', 'max']);
const gifQualitySchema = z.enum(['low', 'medium', 'high']);

export const clipAspects = aspectSchema.options;
export const clipChoices = {
  mp4: { heights: [480, 720, 1080, 1440, 2160], frameRates: [30, 60], qualities: mp4QualitySchema.options },
  gif: { heights: [240, 360, 480, 720], frameRates: [15, 25, 50], qualities: gifQualitySchema.options },
};

const clipOptionsSchema = z.object({
  format: z.catch(z.enum(['mp4', 'gif', 'meme']), 'mp4'),
  aspect: z.catch(aspectSchema, '16:9'),
  mp4: z.catch(
    z.object({
      height: z.literal(clipChoices.mp4.heights),
      frameRate: z.literal(clipChoices.mp4.frameRates),
      quality: mp4QualitySchema,
    }),
    { height: 1080, frameRate: 60, quality: 'medium' },
  ),
  gif: z.catch(
    z.object({
      height: z.literal(clipChoices.gif.heights),
      frameRate: z.literal(clipChoices.gif.frameRates),
      quality: gifQualitySchema,
    }),
    { height: 360, frameRate: 25, quality: 'medium' },
  ),
  texts: z.catch(z.object({ topText: z.string(), bottomText: z.string() }), { topText: 'sample', bottomText: 'text' }),
  sounds: z.catch(z.array(z.enum(['song', 'hitsounds'])), ['song', 'hitsounds']),
});

export type ClipOptions = z.infer<typeof clipOptionsSchema>;

const storageKey = 'chroviewer.clip.v1';

export function loadClipOptions() {
  return Result.try(() => clipOptionsSchema.parse(JSON.parse(localStorage.getItem(storageKey) ?? '{}'))).unwrapOr(
    clipOptionsSchema.parse({}),
  );
}

export function saveClipOptions(options: ClipOptions) {
  localStorage.setItem(storageKey, JSON.stringify(options));
}

export const aspectRatios = { '16:9': 16 / 9, '1:1': 1, '9:16': 9 / 16 };

function frameSize(aspect: ClipOptions['aspect'], shortSide: number) {
  const ratio = aspectRatios[aspect];
  const longSide = Math.round((shortSide * Math.max(ratio, 1 / ratio)) / 2) * 2;
  return ratio >= 1 ? { width: longSide, height: shortSide } : { width: shortSide, height: longSide };
}

export const memePreset = { height: 240, frameRate: 20, quality: { colors: 22, tolerance: 12 } };

export function clipOutput(options: ClipOptions, seconds: number) {
  const { height, frameRate } = options.format === 'meme' ? memePreset : options[options.format];
  return {
    size: frameSize(options.aspect, height),
    frameRate,
    frameCount: Math.max(1, Math.round(seconds * frameRate)),
  };
}

export const audioBitrate = 160_000;
export const fitBytes = 10_000_000;
export const fitHeadroom = 0.94;
const minimumFitBitrate = 1_000_000;
const minimumFitBitsPerPixel = 0.085;
const fitSizes = [
  { height: 1080, frameRate: 60 },
  { height: 720, frameRate: 60 },
  { height: 720, frameRate: 30 },
];
const smallestFitSize = { height: 480, frameRate: 30 };
const referencePixels = 1920 * 1080;
const referenceBitrates = { low: 8_000_000, medium: 12_000_000, high: 28_000_000, max: 80_000_000 };
const maximumBitrate = 240_000_000;

function fitBitrate(seconds: number) {
  return (fitBytes * 8 * fitHeadroom) / seconds - audioBitrate;
}

export function canFit(seconds: number) {
  return fitBitrate(seconds) >= minimumFitBitrate;
}

export function resolveClipOptions(options: ClipOptions, seconds: number, canExportMp4: boolean): ClipOptions {
  if (options.format === 'meme') return { ...options, aspect: '1:1' };
  if (options.format === 'gif') return options;
  if (!canExportMp4) return { ...options, format: 'gif' };
  if (options.mp4.quality !== 'fit') return options;
  if (!canFit(seconds)) return { ...options, mp4: { ...options.mp4, quality: 'medium' } };
  const fitted = fitSizes.find(({ height, frameRate }) => {
    const size = frameSize(options.aspect, height);
    return fitBitrate(seconds) / (size.width * size.height * frameRate) >= minimumFitBitsPerPixel;
  });
  return { ...options, mp4: { ...(fitted ?? smallestFitSize), quality: 'fit' } };
}

export function videoBitrate({ aspect, mp4 }: ClipOptions, seconds: number) {
  const { width, height } = frameSize(aspect, mp4.height);
  const scale = ((width * height) / referencePixels) ** 0.85 * (mp4.frameRate / 60) ** 0.6;
  const target =
    mp4.quality === 'fit'
      ? Math.min(fitBitrate(seconds), referenceBitrates.high * scale)
      : referenceBitrates[mp4.quality] * scale;
  return Math.round(Math.min(target, maximumBitrate));
}

export function estimateMp4Bytes(options: ClipOptions, seconds: number) {
  const audio = options.sounds.length > 0 ? audioBitrate : 0;
  return ((videoBitrate(options, seconds) + audio) * seconds) / 8;
}

export const gifQualitySettings = {
  low: { colors: 48, tolerance: 8 },
  medium: { colors: 128, tolerance: 5 },
  high: { colors: 255, tolerance: 2 },
};
