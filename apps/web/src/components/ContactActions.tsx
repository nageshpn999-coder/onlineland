'use client';

import { useLocale, useTranslations } from 'next-intl';
import { BRAND, type LeadChannel, type Locale } from '@onlineland/shared';
import { useDealerRef } from '@/lib/dealer-ref';
import { PHONE_TEL, whatsappLink } from '@/lib/whatsapp';
import { ChatIcon, PhoneIcon } from './icons';

/** Records a WhatsApp/call click as a lead for the CRM. Never blocks or breaks the click itself. */
function logClick(propertyId: string, channel: LeadChannel, locale: Locale, refId: string | null) {
  import('@/lib/leads')
    .then(({ createLead }) => createLead({ propertyId, channel, locale, refId }))
    .catch((err) => console.warn('[lead] click not recorded:', err?.message));
}

type Props = { propertyId: string; code: string; title: string; price: string; variant?: 'stacked' | 'bar' };

export function ContactActions({ propertyId, code, title, price, variant = 'stacked' }: Props) {
  const t = useTranslations('property');
  const locale = useLocale() as Locale;
  const { refId, dealer } = useDealerRef();
  const link = `https://${BRAND.domain}/${locale}/properties/${code}${dealer && refId ? `?ref=${encodeURIComponent(refId)}` : ''}`;
  // A paid dealer's own share link shows the dealer's number (D7); otherwise OnlineLand's.
  const wa = dealer
    ? `https://wa.me/91${dealer.phone}?text=${encodeURIComponent(t('whatsappMessageDealer', { name: dealer.name, code, title, price, link }))}`
    : whatsappLink(t('whatsappMessage', { code, title, price, link }));
  const tel = dealer ? `tel:+91${dealer.phone}` : PHONE_TEL;

  const size = variant === 'bar' ? 'flex-auto text-[15px]' : 'w-full sm:w-auto sm:flex-1 lg:w-full lg:flex-none';
  const pad = variant === 'bar' ? 'px-3' : 'px-5';
  const waClass = `inline-flex h-12 ${size} items-center justify-center gap-2 whitespace-nowrap rounded-full bg-field ${pad} font-semibold text-white hover:bg-[#0b5532]`;
  const callClass = `inline-flex h-12 ${size} items-center justify-center gap-2 whitespace-nowrap rounded-full border border-brand ${pad} font-semibold text-brand hover:bg-brand hover:text-white`;

  const buttons = (
    <>
      <a href={wa} target="_blank" rel="noopener" className={waClass} onClick={() => logClick(propertyId, 'whatsapp', locale, refId)} data-testid="whatsapp-link">
        <ChatIcon className="size-5" />
        {t('askDetails')}
      </a>
      <a href={tel} className={callClass} onClick={() => logClick(propertyId, 'call', locale, refId)} data-testid="call-link">
        <PhoneIcon className="size-5" />
        {t('call')}
      </a>
    </>
  );

  if (variant === 'bar') {
    return (
      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-3 border-t border-line bg-paper/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
        {buttons}
      </div>
    );
  }
  return <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">{buttons}</div>;
}
