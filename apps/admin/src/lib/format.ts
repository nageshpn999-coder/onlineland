import { getCategory, totalPrice, type AreaUnit, type Locale, type LocalizedText, type PriceBasis, type TimestampLike } from '@onlineland/shared';

export const tx = (v: LocalizedText | undefined | null, locale: Locale) =>
  v ? v[locale] || v[locale === 'te' ? 'en' : 'te'] || '' : '';

export function inr(n: number | null | undefined): string {
  if (typeof n !== 'number') return '—';
  if (n >= 1_00_00_000) return `₹${(n / 1_00_00_000).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  if (n >= 1_00_000) return `₹${(n / 1_00_000).toFixed(2).replace(/\.?0+$/, '')} L`;
  return `₹${n.toLocaleString('en-IN')}`;
}

const PER_UNIT: Record<AreaUnit, LocalizedText> = {
  acre: { te: 'ఎకరానికి', en: 'per acre' },
  gunta: { te: 'గుంటకు', en: 'per gunta' },
  'sq-yd': { te: 'గజానికి', en: 'per sq. yd' },
  'sq-ft': { te: 'చ. అడుగుకు', en: 'per sq. ft' },
};

/** The price in words, as buyers will read it: "₹17 లక్షలు ఎకరానికి, మొత్తం ₹1.02 కోట్లు". */
export function priceWords(p: { price: number; priceBasis: PriceBasis; area: number; areaUnit: AreaUnit }, locale: Locale): string {
  const te = locale === 'te';
  const money = (n: number) => inr(n).replace(/ Cr$/, te ? ' కోట్లు' : ' crore').replace(/ L$/, te ? ' లక్షలు' : ' lakh');
  if (p.priceBasis === 'per-month') return `${money(p.price)} ${te ? 'నెలకు' : 'per month'}`;
  if (p.priceBasis === 'total') return money(p.price);
  return `${money(p.price)} ${PER_UNIT[p.areaUnit][locale]}${p.area > 0 ? `, ${te ? 'మొత్తం' : 'total'} ${money(totalPrice(p))}` : ''}`;
}

export function toMs(v: unknown): number | null {
  if (!v) return null;
  if (typeof (v as TimestampLike).toMillis === 'function') return (v as TimestampLike).toMillis();
  return null;
}

export function date(v: unknown, withTime = false): string {
  const ms = toMs(v);
  if (ms === null) return '—';
  return new Date(ms).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
}

export const categoryLabel = (id: string, locale: Locale) => getCategory(id)?.label[locale] ?? id;

/** 10-digit Indian number from "+91…" or plain digits. */
export const mobile10 = (p: string | null | undefined) => (p ? p.replace(/\D/g, '').slice(-10) : '');

export const waLink = (phone: string, text = '') =>
  `https://wa.me/91${mobile10(phone)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

/** True when a timestamp is later than now (e.g. a plan still running). */
export const isFuture = (v: unknown) => (toMs(v) ?? 0) > Date.now();
