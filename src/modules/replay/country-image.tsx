import { Globe } from 'lucide-react';
import { useFormatter, useTranslations } from 'use-intl';

interface CountryImageProps {
  country: string;
  size?: number;
}

export function CountryImage({ country, size = 16 }: CountryImageProps) {
  const format = useFormatter();
  const t = useTranslations('replay');
  const countryCode = country.toUpperCase();
  const countryName = /^[A-Z]{2}$/.test(countryCode) ? format.displayName(countryCode, { type: 'region' }) : undefined;

  if (countryName === undefined || countryName === countryCode) {
    return <Globe size={size} aria-label={t('unknownCountry')} />;
  }

  const first = (0x1f1e6 + countryCode.charCodeAt(0) - 65).toString(16);
  const second = (0x1f1e6 + countryCode.charCodeAt(1) - 65).toString(16);

  return (
    <img
      className="max-w-none shrink-0"
      src={`${import.meta.env.BASE_URL}twemoji/${first}-${second}.png`}
      alt={countryName}
      title={countryName}
      width={size}
      height={size}
    />
  );
}
