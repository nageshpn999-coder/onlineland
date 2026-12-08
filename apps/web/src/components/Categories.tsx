import { useLocale, useTranslations } from 'next-intl';
import { PROPERTY_CATEGORIES, type Locale } from '@onlineland/shared';
import { Link } from '@/i18n/navigation';
import Image from 'next/image';

/** Categories laid out like parcels on a survey sheet, each with its 3D artwork; agricultural land, the core business, takes the largest parcel. */
/** Each category gets its own soft colour so similar-looking icons are still easy to tell apart. */
const TINTS: Record<string, string> = {
  agricultural: '#E6F4EA',
  'open-plot': '#FFF6D6',
  flat: '#E5EFFD',
  apartment: '#EEE8FB',
  villa: '#FFEDE0',
  'luxury-home': '#FBF1D9',
  commercial: '#E0F4F3',
  farmhouse: '#EEF5DC',
  rental: '#FCE8EF',
};

export function Categories() {
  const t = useTranslations('categories');
  const locale = useLocale() as Locale;

  return (
    <section id="categories" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <div className="max-w-2xl">
        <h2 className="text-[2rem] font-bold leading-tight tracking-tight text-ink [font-stretch:90%] sm:text-[2.4rem]">
          {t('title')}
        </h2>
        <p className="mt-3 text-ink-soft">{t('lead')}</p>
      </div>

      <ul className="mt-10 grid grid-cols-2 border-l border-t border-line lg:grid-cols-4">
        {PROPERTY_CATEGORIES.map((c) => {
          const isLead = c.id === 'agricultural';
          return (
            <li
              key={c.id}
              className={`border-b border-r border-line ${isLead ? 'col-span-2 lg:row-span-2' : ''}`}
            >
              <Link
                href={{ pathname: '/properties', query: { type: c.id, purpose: c.id === 'rental' ? 'rent' : 'sale' } }}
                data-testid={`cat-${c.id}`}
                style={{ backgroundColor: TINTS[c.id] }}
                className={`group relative flex h-full flex-col justify-between gap-6 p-5 hover:brightness-[0.96] motion-reduce:transition-none sm:p-6 ${
                  isLead ? 'min-h-44 overflow-hidden lg:min-h-full' : 'min-h-28 sm:min-h-36'
                }`}
              >
                <Image
                  src={`/categories/${c.id}.webp`}
                  alt=""
                  aria-hidden
                  width={256}
                  height={256}
                  sizes={isLead ? '(min-width: 1024px) 224px, 160px' : '96px'}
                  className={`relative object-contain transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none ${
                    isLead ? 'size-40 lg:size-56' : 'size-20 sm:size-24'
                  }`}
                />
                <span
                  className={`relative font-display font-semibold leading-snug text-ink [overflow-wrap:normal] [word-break:keep-all] hyphens-none ${
                    isLead ? 'text-[1.7rem] sm:text-[2rem]' : 'text-[1.15rem]'
                  }`}
                >
                  {c.label[locale]}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
