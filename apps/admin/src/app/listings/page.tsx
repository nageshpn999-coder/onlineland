'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { collection, doc, limit, orderBy, query, serverTimestamp, Timestamp, updateDoc, where } from 'firebase/firestore';
import { AREA_UNITS, priceLooksWrong, youTubeThumb, youTubeWatch, type AreaUnit, type DealerPublic, type PriceBasis, type Property, type PropertyMedia, type PropertyPrivateContact, type PropertyStats, type UserProfile } from '@onlineland/shared';
import { Shell } from '@/components/Shell';
import { Badge, Button, Drawer, ErrorText, Field, Input, KV, PageHeader, RowButton, Select, StateBox, Tabs, TextArea } from '@/components/ui';
import { callFn, errorText, fb, storageUrl } from '@/lib/firebase';
import { categoryLabel, date, isFuture, mobile10, priceWords, toMs, tx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useLiveDoc, useLiveQuery } from '@/lib/live';

type Status = 'pending' | 'approved' | 'rejected' | 'sold' | 'expired';
const STATUSES: Status[] = ['pending', 'approved', 'rejected', 'sold', 'expired'];
const DAY = 86_400_000;

export default function ListingsPage() {
  return (
    <Shell>
      <Suspense>
        <Listings />
      </Suspense>
    </Shell>
  );
}

function Listings() {
  const { t, locale } = useI18n();
  const params = useSearchParams();
  const initial = (STATUSES as string[]).includes(params.get('status') ?? '') ? (params.get('status') as Status) : 'pending';
  const [status, setStatus] = useState<Status>(initial);
  const [open, setOpen] = useState<string | null>(null);
  const list = useLiveQuery<Property>(
    () => query(collection(fb().db, 'properties'), status === 'sold' ? where('status', 'in', ['sold', 'rented']) : where('status', '==', status), orderBy('createdAt', 'desc'), limit(100)),
    `listings-${status}`,
  );

  return (
    <>
      <PageHeader title={t('listings')} />
      <Tabs value={status} onChange={setStatus} options={STATUSES.map((s) => ({ id: s, label: s === 'pending' ? `${s} ⏳` : s }))} />
      <StateBox loading={list.loading} error={list.error} empty={!list.loading && list.rows.length === 0} />
      <div className="space-y-2">
        {list.rows.map(({ id, data: p }) => (
          <RowButton key={id} onClick={() => setOpen(id)} label={`${p.code ?? id} ${tx(p.title, locale)}`}>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{tx(p.title, locale) || '—'}</span>
              <span className="text-sm text-ink-soft">
                {p.code ?? '—'} · {categoryLabel(p.category, locale)} · {p.location?.mandal || p.location?.district}
              </span>
            </span>
            <span className={`text-sm ${priceLooksWrong(p) ? 'font-semibold text-red-700' : ''}`}>{priceLooksWrong(p) ? '⚠️ ' : ''}{priceWords(p, locale)}</span>
            <span className="text-sm text-ink-soft">{date(p.createdAt)}</span>
            <span className="flex gap-1">
              {p.isFeatured && <Badge value="active">★</Badge>}
              <Badge value={p.status}>{p.source}</Badge>
            </span>
          </RowButton>
        ))}
      </div>
      {open && <ListingDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function ListingDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, locale } = useI18n();
  const prop = useLiveDoc<Property>(() => doc(fb().db, 'properties', id), `p-${id}`);
  const p = prop.data;
  const media = useLiveQuery<PropertyMedia>(() => query(collection(fb().db, 'properties', id, 'media'), orderBy('order')), `m-${id}`);
  const contact = useLiveDoc<PropertyPrivateContact>(() => doc(fb().db, 'properties', id, 'private', 'contact'), `c-${id}`);
  const stats = useLiveDoc<PropertyStats>(() => doc(fb().db, 'propertyStats', id), `s-${id}`);
  const ownerId = p?.ownerId ?? null;
  const owner = useLiveDoc<UserProfile>(ownerId ? () => doc(fb().db, 'users', ownerId) : null, `u-${ownerId}`);
  const dealer = useLiveDoc<DealerPublic>(ownerId ? () => doc(fb().db, 'dealers', ownerId) : null, `d-${ownerId}`);

  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmSold, setConfirmSold] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const review = (decision: 'approve' | 'reject') =>
    run(async () => {
      await callFn('reviewProperty', { propertyId: id, decision, ...(decision === 'reject' ? { reason } : {}) });
      setRejecting(false);
    });
  const remove = () =>
    run(async () => {
      await callFn('deleteProperty', { propertyId: id });
      onClose();
    });
  const update = (data: Record<string, unknown>) => run(() => updateDoc(doc(fb().db, 'properties', id), { ...data, updatedAt: serverTimestamp() }));

  const featuredUntil = toMs(p?.featuredUntil);

  return (
    <Drawer title={p?.code ?? t('property')} onClose={onClose}>
      <StateBox loading={prop.loading} error={prop.error} />
      {p && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge value={p.status} />
            {p.isFeatured && <Badge value="active">★ {t('featured')}{featuredUntil ? ` → ${date(p.featuredUntil)}` : ''}</Badge>}
            {p.docsVerified && <Badge value="approved">{t('docsVerified')}</Badge>}
          </div>
          <div>
            <h3 className="text-lg font-bold">{tx(p.title, locale)}</h3>
            <p className="whitespace-pre-line text-sm text-ink-soft">{tx(p.description, locale)}</p>
          </div>

          {photosOf(media.rows).length > 0 && (
            <div className="grid grid-cols-3 gap-2" aria-label={t('photos')}>
              {photosOf(media.rows).map((m) => (
                // eslint-disable-next-line @next/next/no-img-element -- Storage URLs, static export
                <img key={m.id} src={storageUrl(m.data.storagePath) ?? ''} alt="" className="aspect-[4/3] w-full rounded object-cover" />
              ))}
            </div>
          )}
          {media.rows
            .filter((m) => m.data.type === 'video' || m.data.type === 'youtube')
            .map((m) =>
              m.data.type === 'video' ? (
                <video
                  key={m.id}
                  controls
                  preload="metadata"
                  poster={storageUrl(m.data.posterPath) ?? undefined}
                  src={storageUrl(m.data.storagePath) ?? undefined}
                  className="aspect-video w-full rounded bg-ink"
                  data-testid="admin-video"
                />
              ) : (
                <a
                  key={m.id}
                  href={youTubeWatch(m.data.youtubeId ?? '')}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-3 rounded border border-line p-2 text-sm font-semibold text-brand"
                  data-testid="admin-youtube"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail */}
                  <img src={youTubeThumb(m.data.youtubeId ?? '')} alt="" className="h-16 w-28 rounded object-cover" />
                  ▶ YouTube ↗
                </a>
              ),
            )}

          <div>
            <KV label={t('price')}>{priceWords(p, locale)}</KV>
            <KV label={t('area')}>{p.area} {p.areaUnit}</KV>
            <KV label={t('location')}>{[p.location.village, p.location.mandal, p.location.district].filter(Boolean).join(', ')}</KV>
            <KV label="Category">{categoryLabel(p.category, locale)} · {p.purpose}</KV>
            <KV label={t('date')}>{date(p.createdAt, true)}</KV>
            {stats.data && <KV label={t('stats')}>{stats.data.views ?? 0} / {stats.data.shares ?? 0} / {stats.data.leads ?? 0}</KV>}
            {p.listingPaidUntil && <KV label={t('kindListing')}>{date(p.listingPaidUntil)}</KV>}
          </div>

          {!editing && priceLooksWrong(p) && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm font-semibold text-red-800">⚠️ {t('priceLooksWrong')}</p>}
          {editing ? <EditListing id={id} p={p} onDone={() => setEditing(false)} /> : <Button onClick={() => setEditing(true)}>✏️ {t('editListing')}</Button>}

          <div className="rounded-md border border-line p-3">
            <h4 className="mb-1 font-bold">{t('owner')}</h4>
            <KV label="Name">{owner.data?.name || contact.data?.ownerName || '—'}</KV>
            <KV label={t('role')}>{owner.data?.role ?? p.source}</KV>
            <KV label={t('plan')}>
              {dealer.data && isFuture(dealer.data.validUntil) ? `${dealer.data.planId} → ${date(dealer.data.validUntil)}` : t('noPlan')}
              {dealer.data?.verified ? ' ✓' : ''}
            </KV>
            <KV label={t('ownerContact')}>
              {contact.data?.ownerPhone ? (
                <a className="text-brand underline" href={`tel:+91${mobile10(contact.data.ownerPhone)}`}>{contact.data.ownerPhone}</a>
              ) : (owner.data?.phone ?? '—')}
            </KV>
            {contact.data?.commissionTerms && <KV label="Commission">{contact.data.commissionTerms}</KV>}
          </div>

          <ErrorText>{error}</ErrorText>

          {p.status === 'pending' && !rejecting && (
            <div className="flex flex-wrap gap-2">
              <Button tone="field" disabled={busy} onClick={() => review('approve')}>{t('approve')}</Button>
              <Button tone="danger" disabled={busy} onClick={() => setRejecting(true)}>{t('reject')}</Button>
            </div>
          )}
          {rejecting && (
            <div className="space-y-2">
              <Field label={t('rejectReason')}>
                <TextArea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
              </Field>
              <div className="flex gap-2">
                <Button tone="danger" disabled={busy || reason.trim().length < 3} onClick={() => review('reject')}>{t('reject')}</Button>
                <Button tone="quiet" onClick={() => setRejecting(false)}>{t('cancel')}</Button>
              </div>
            </div>
          )}
          {p.status === 'rejected' && p.rejectReason && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800">{p.rejectReason}</p>}

          {/* Marked sold by mistake (or the deal fell through): one tap puts it back, same code and link. */}
          {(p.status === 'sold' || p.status === 'rented') && (
            <div className="space-y-2 rounded-md bg-amber-50 p-3">
              <p className="text-sm text-amber-900">{t('relistHint')}</p>
              <Button tone="field" disabled={busy} onClick={() => update({ status: 'approved' })}>↩️ {t('relist')}</Button>
            </div>
          )}

          {p.status === 'approved' && confirmSold && (
            <div className="space-y-2 rounded-md bg-amber-50 p-3">
              <p className="text-sm font-semibold text-amber-900">{t('soldWarn')}</p>
              <div className="flex gap-2">
                <Button disabled={busy} onClick={() => { setConfirmSold(false); void update({ status: p.purpose === 'rent' ? 'rented' : 'sold' }); }}>{t('soldYes')}</Button>
                <Button tone="quiet" disabled={busy} onClick={() => setConfirmSold(false)}>{t('cancel')}</Button>
              </div>
            </div>
          )}

          {p.status === 'approved' && !confirmSold && (
            <div className="flex flex-wrap gap-2">
              {p.isFeatured ? (
                <Button tone="quiet" disabled={busy} onClick={() => update({ isFeatured: false, featuredUntil: null })}>{t('unfeature')}</Button>
              ) : (
                <Button disabled={busy} onClick={() => update({ isFeatured: true, featuredUntil: Timestamp.fromMillis(Date.now() + 7 * DAY) })}>★ {t('featureWeek')}</Button>
              )}
              <Button tone="quiet" disabled={busy} onClick={() => update({ docsVerified: !p.docsVerified })}>
                {p.docsVerified ? '✓ ' : ''}{t('docsVerified')}
              </Button>
              <Button tone="quiet" disabled={busy} onClick={() => setConfirmSold(true)}>{t('markSold')}</Button>
              {p.code && (
                <a className="inline-flex min-h-10 items-center px-2 text-sm text-brand underline" target="_blank" rel="noreferrer" href={`https://onlineland.in/${locale}/properties/${p.code}`}>
                  onlineland.in ↗
                </a>
              )}
            </div>
          )}

          <div className="border-t border-line pt-4">
            {confirmDelete ? (
              <div className="space-y-2 rounded-md bg-red-50 p-3">
                <p className="text-sm text-red-800">{t('deleteListingWarn')}</p>
                <div className="flex gap-2">
                  <Button tone="danger" disabled={busy} onClick={remove}>{t('deleteListingYes')}</Button>
                  <Button tone="quiet" disabled={busy} onClick={() => setConfirmDelete(false)}>{t('cancel')}</Button>
                </div>
              </div>
            ) : (
              <Button tone="quiet" disabled={busy} onClick={() => setConfirmDelete(true)}>🗑 {t('deleteListing')}</Button>
            )}
          </div>
        </>
      )}
    </Drawer>
  );
}

/** Fix what the owner typed: title, price, area, description. Status, code, photos and link stay as they are. */
function EditListing({ id, p, onDone }: { id: string; p: Property; onDone: () => void }) {
  const { t, locale } = useI18n();
  const [f, setF] = useState({
    title: p.title.te, titleEn: p.title.en, description: p.description.te, descriptionEn: p.description.en,
    price: String(p.price), priceBasis: p.priceBasis, area: String(p.area), areaUnit: p.areaUnit,
  });
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const next = { price: Number(f.price), priceBasis: f.priceBasis, area: Number(f.area), areaUnit: f.areaUnit };
  const odd = next.price > 0 && priceLooksWrong(next);
  const ok = next.price > 0 && next.price < 1e11 && next.area > 0 && (f.title.trim() || f.titleEn.trim()) && (!odd || sure);

  async function save() {
    setBusy(true);
    setError('');
    try {
      await updateDoc(doc(fb().db, 'properties', id), {
        title: { te: f.title.trim(), en: f.titleEn.trim() },
        description: { te: f.description.trim(), en: f.descriptionEn.trim() },
        ...next,
        updatedAt: serverTimestamp(),
      });
      onDone();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-md border-2 border-brand p-3" data-testid="edit-listing">
      <Field label={t('editTitle')}><Input value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      <Field label={t('editTitleEn')}><Input value={f.titleEn} maxLength={120} onChange={(e) => setF({ ...f, titleEn: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('editPrice')}>
          <Input inputMode="numeric" value={f.price} onChange={(e) => { setF({ ...f, price: e.target.value.replace(/[^0-9]/g, '') }); setSure(false); }} />
        </Field>
        <Field label={t('editBasis')}>
          <Select value={f.priceBasis} onChange={(e) => { setF({ ...f, priceBasis: e.target.value as PriceBasis }); setSure(false); }}>
            {p.purpose === 'rent' ? <option value="per-month">{t('basisMonth')}</option> : (
              <>
                <option value="total">{t('basisTotal')}</option>
                <option value="per-unit">{t('basisUnit')}</option>
              </>
            )}
          </Select>
        </Field>
        <Field label={t('area')}>
          <Input inputMode="decimal" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value.replace(/[^0-9.]/g, '') })} />
        </Field>
        <Field label={t('editUnit')}>
          <Select value={f.areaUnit} onChange={(e) => { setF({ ...f, areaUnit: e.target.value as AreaUnit }); setSure(false); }}>
            {AREA_UNITS.map((u) => <option key={u.id} value={u.id}>{u.label[locale]}</option>)}
          </Select>
        </Field>
      </div>
      {next.price > 0 && <p data-testid="price-words" className={`text-lg font-bold ${odd ? 'text-red-700' : 'text-field'}`}>{priceWords(next, locale)}</p>}
      {odd && (
        <label className="flex items-start gap-2 rounded-md bg-red-50 p-3 text-sm text-red-800">
          <input type="checkbox" className="mt-1" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          <span>{t('priceLooksWrong')} {t('priceSure')}</span>
        </label>
      )}
      <Field label={t('editDescription')}><TextArea value={f.description} maxLength={4000} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      <Field label={t('editDescriptionEn')}><TextArea value={f.descriptionEn} maxLength={4000} onChange={(e) => setF({ ...f, descriptionEn: e.target.value })} /></Field>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button tone="field" disabled={busy || !ok} onClick={save}>{t('save')}</Button>
        <Button tone="quiet" disabled={busy} onClick={onDone}>{t('cancel')}</Button>
      </div>
    </div>
  );
}

/** Photos only (media docs saved before videos existed have no type). */
const photosOf = <T extends { data: PropertyMedia }>(rows: T[]) => rows.filter((m) => (m.data.type ?? 'photo') === 'photo');
