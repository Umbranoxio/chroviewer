export function environmentUrl(path: string) {
  return `${import.meta.env.BASE_URL}environments/${path}?v=${import.meta.env.ENVIRONMENTS_HASH}`;
}
