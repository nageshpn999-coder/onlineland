import type { Metadata } from 'next';
import Image from 'next/image';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { APP_DOWNLOAD_PATH, PLAY_URL } from '@/lib/app';
import { PHONE_DISPLAY, whatsappLink } from '@/lib/whatsapp';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'appPage' });
  return {
    title: `${t('title')} | OnlineLand`,
    description: t('lead'),
    alternates: { canonical: `/${locale}/app`, languages: { te: '/te/app', en: '/en/app' } },
  };
}

const ART = ['agricultural', 'open-plot', 'villa'] as const;

/** onlineland.in/app — the one link we share for installing the Android app. */
export default async function AppPage({ params }: { params: Params }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('appPage');
  const steps = PLAY_URL ? (['play1', 'play2'] as const) : (['step1', 'step2', 'step3', 'step4', 'step5'] as const);

  return (
    <div className="bg-mist">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
        <section className="rounded-[var(--radius-plot)] border border-line bg-paper p-6 sm:p-10">
          <div className="flex -space-x-4">
            {ART.map((id) => (
              <Image key={id} src={`/categories/${id}.webp`} alt="" aria-hidden width={256} height={256} sizes="96px" className="size-20 object-contain sm:size-24" />
            ))}
          </div>
          <h1 className="mt-4 text-[2.2rem] font-bold leading-tight text-ink [font-stretch:90%] sm:text-[2.8rem]">{t('title')}</h1>
          <p className="mt-3 max-w-xl text-lg text-ink-soft">{t('lead')}</p>

          <a
            href={PLAY_URL || APP_DOWNLOAD_PATH}
            data-testid="app-download"
            className="mt-8 inline-flex h-14 items-center gap-3 rounded-full bg-field px-7 text-lg font-semibold text-white hover:bg-[#0c5a35] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v12m0 0-5-5m5 5 5-5M5 21h14" />
            </svg>
            {PLAY_URL ? t('playButton') : t('button')}
          </a>
          {!PLAY_URL && <p className="mt-3 text-sm text-ink-soft">{t('size')}</p>}
        </section>

        <section className="mt-8 rounded-[var(--radius-plot)] border border-line bg-paper p-6 sm:p-10">
          <h2 className="text-xl font-bold text-ink">{t('howTitle')}</h2>
          <ol className="mt-5 space-y-4">
            {steps.map((k, i) => (
              <li key={k} className="flex gap-4">
                <span className="flex size-9 flex-none items-center justify-center rounded-full bg-mist font-bold text-brand">{i + 1}</span>
                <span className="pt-1 leading-relaxed text-ink">{t(k)}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-8 rounded-[var(--radius-plot)] border border-field/30 bg-field-soft p-6 sm:p-8">
          <h2 className="text-lg font-bold text-ink">{t('safeTitle')}</h2>
          <p className="mt-2 leading-relaxed text-ink">{t('safe')}</p>
          <a href={whatsappLink()} className="mt-4 inline-block font-semibold text-field underline underline-offset-4">
            {t('help', { phone: PHONE_DISPLAY })}
          </a>
        </section>
      </div>
    </div>
  );
}
