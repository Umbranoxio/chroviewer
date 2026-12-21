export function isBeatSaverKey(value: string) {
  return /^[0-9a-f]{1,16}$/i.test(value);
}
