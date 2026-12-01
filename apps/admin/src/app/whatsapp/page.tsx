'use client';

import { useState } from 'react';
import { collection, doc, limit, orderBy, query, setDoc } from 'firebase/firestore';
import { DEFAULT_WHATSAPP, type WaMessage, type WhatsappSettings } from '@onlineland/shared';
import { Shell } from '@/components/Shell';
import { Badge, Button, ErrorText, Field, Input, PageHeader, StateBox } from '@/components/ui';
import { callFn, errorText, fb } from '@/lib/firebase';
import { date, inr } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useLiveDoc, useLiveQuery } from '@/lib/live';

export default function WhatsappPage() {
  return (
    <Shell>
      <Whatsapp />
    </Shell>
  );
}

const month = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 7);

function Whatsapp() {
  const { t } = useI18n();
  const live = useLiveDoc<Partial<WhatsappSettings>>(() => doc(fb().db, 'settings', 'whatsapp'), 'wa-settings');
  const usage = useLiveDoc<{ spentInr?: number; marketing?: number; utility?: number }>(() => doc(fb().db, 'waUsage', month()), `wa-usage-${month()}`);
  const log = useLiveQuery<WaMessage>(() => query(collection(fb().db, 'waMessages'), orderBy('createdAt', 'desc'), limit(100)), 'wa-log');
  const [edit, setEdit] = useState<WhatsappSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  if (live.loading || live.error) return <StateBox loading={live.loading} error={live.error} />;
  const S: WhatsappSettings = edit ?? { ...DEFAULT_WHATSAPP, ...(live.data ?? {}) };
  const set = (patch: Partial<WhatsappSettings>) => setEdit({ ...S, ...patch });

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await fn();
      setMsg(t('saved'));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const save = () => act(async () => {
    await setDoc(doc(fb().db, 'settings', 'whatsapp'), S);
    setEdit(null);
  });
  const run = (action: 'test' | 'weekly') => act(async () => {
    const r = await callFn<Record<string, unknown>>('runWhatsapp', { action });
    setMsg(JSON.stringify(r));
  });
  const spent = usage.data?.spentInr ?? 0;

  return (
    <>
      <PageHeader title="WhatsApp">
        <Button disabled={busy || !edit} onClick={save}>{t('save')}</Button>
      </PageHeader>
      {msg && <p className="mb-3 text-sm text-green-800">{msg}</p>}
      {error && <ErrorText>{error}</ErrorText>}

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-line bg-paper p-4">
          <p className="text-sm text-ink-soft">{t('waMonthSpend')}</p>
          <p className="font-display text-2xl font-bold">{inr(Math.round(spent))} / {inr(S.monthlyCapInr)}</p>
          <p className="text-sm text-ink-soft">{t('waMarketing')}: {usage.data?.marketing ?? 0} · {t('waUtility')}: {usage.data?.utility ?? 0}</p>
        </div>
        <div className="rounded-lg border border-line bg-paper p-4 md:col-span-2">
          <p className="text-sm text-ink-soft">{t('waStatus')}</p>
          <p className="font-semibold">{S.enabled ? (S.phoneNumberId ? t('waOn') : t('waNoNumber')) : t('waOff')}</p>
          <p className="mt-1 text-sm text-ink-soft">{t('waHowTo')}</p>
        </div>
      </div>

      <section className="mb-8 space-y-3 rounded-lg border border-line bg-paper p-4">
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={S.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> {t('waEnabled')}
        </label>
        <Field label={t('waPhoneNumberId')} hint={t('waPhoneNumberIdHint')}>
          <Input value={S.phoneNumberId} onChange={(e) => set({ phoneNumberId: e.target.value.trim() })} inputMode="numeric" />
        </Field>
        <Field label={t('waCap')}>
          <Input type="number" min={0} value={S.monthlyCapInr} onChange={(e) => set({ monthlyCapInr: Math.max(0, Number(e.target.value) || 0) })} />
        </Field>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={S.marketingEnabled} onChange={(e) => set({ marketingEnabled: e.target.checked })} /> {t('waMarketingOn')}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={S.weeklyDigest} onChange={(e) => set({ weeklyDigest: e.target.checked })} /> {t('waWeeklyOn')}
        </label>
        <div className="flex flex-wrap gap-2 pt-2">
          <Button tone="quiet" disabled={busy} onClick={() => run('test')}>{t('waTest')}</Button>
          <Button tone="quiet" disabled={busy} onClick={() => run('weekly')}>{t('waWeeklyNow')}</Button>
        </div>
      </section>

      <h2 className="mb-2 font-display text-lg font-bold">{t('waLog')}</h2>
      <StateBox loading={log.loading} error={log.error} empty={!log.loading && log.rows.length === 0} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <tbody>
            {log.rows.map(({ id, data: m }) => (
              <tr key={id} className="border-b border-line align-top">
                <td className="py-2 pr-3 whitespace-nowrap text-ink-soft">{date(m.createdAt, true)}</td>
                <td className="py-2 pr-3">{m.direction === 'in' ? '⬅' : '➡'} {m.to ?? m.from ?? ''}</td>
                <td className="py-2 pr-3">{m.type}</td>
                <td className="py-2 pr-3 max-w-md">{m.text ?? m.params?.join(' — ') ?? ''}</td>
                <td className="py-2 pr-3">{m.status && <Badge value={m.status} />} {m.delivery ?? ''} {m.reason ? <span className="text-ink-soft">({m.reason})</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
