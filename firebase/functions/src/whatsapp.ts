/**
 * Phase 10 — WhatsApp follow-up messages (WhatsApp Business Platform, Cloud API, direct with Meta).
 *
 *  - Consent first: a user gets WhatsApp messages only after saying yes in the app (setWhatsappOptIn).
 *    Replying STOP (or ఆపండి) turns it off.
 *  - Welcome (marketing template ol_welcome, buttons "కొనాలి" / "అమ్మాలి") once, when they opt in.
 *  - Every app notice (listing approved, payment approved, plan renewal, enquiry received, visit reminder…)
 *    is copied to WhatsApp with the utility template ol_update ({{1}} title, {{2}} text).
 *  - Website visitors who tick "WhatsApp updates" on a form: consent per number (waContacts), same messages.
 *  - Someone writes to our WhatsApp number first: menu with buttons (కొనాలి / అమ్మాలి / సేవలు), replies,
 *    a lead for the team, and an offer to get the weekly message (free-form, inside the 24-hour window).
 *  - Weekly (Monday 10:00 IST): new listings of the week, marketing template ol_weekly ({{1}} count).
 *  - Monthly spend cap (settings/whatsapp.monthlyCapInr); every message is logged in waMessages.
 *
 * Secrets: the Meta access token and app secret live in Google Secret Manager (WHATSAPP_TOKEN,
 * WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN) and are read at run time, never in code or Firestore.
 * Without a token (or in the emulator) messages are logged as "dry-run" and nothing is sent.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { applicationDefault, getApp } from 'firebase-admin/app';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { auth, CALLABLE, db, DAY_MS, requireAdmin, requireSignedIn, setNoticeHook, type Notice } from './common';

export const GRAPH_VERSION = 'v21.0';

export interface WhatsappSettings {
  enabled: boolean;
  phoneNumberId: string;
  monthlyCapInr: number;
  marketingEnabled: boolean;
  weeklyDigest: boolean;
  languageCode: string;
  /** Rough cost per delivered message incl. 18% GST (Meta India rate card, Jan 2026). */
  marketingCostInr: number;
  utilityCostInr: number;
}

export const DEFAULT_WHATSAPP: WhatsappSettings = {
  enabled: false,
  phoneNumberId: '',
  monthlyCapInr: 3000,
  marketingEnabled: true,
  weeklyDigest: true,
  languageCode: 'te',
  marketingCostInr: 1.02,
  utilityCostInr: 0.14,
};

export const TEMPLATES = {
  welcome: { name: 'ol_welcome', category: 'marketing' },
  update: { name: 'ol_update', category: 'utility' },
  weekly: { name: 'ol_weekly', category: 'marketing' },
} as const;
type TemplateKey = keyof typeof TEMPLATES;

export async function loadWhatsapp(): Promise<WhatsappSettings> {
  const d = (await db.doc('settings/whatsapp').get()).data() ?? {};
  return { ...DEFAULT_WHATSAPP, ...(d as Partial<WhatsappSettings>) };
}

const monthKey = (t = Date.now()) => new Date(t + 5.5 * 3600_000).toISOString().slice(0, 7); // IST month, e.g. 2026-12

// ---------------------------------------------------------------- secrets

const secretCache = new Map<string, { value: string | null; at: number }>();

/** Reads a Secret Manager secret with the function's own identity; cached 10 minutes. null when missing. */
export async function readSecret(name: string): Promise<string | null> {
  if (process.env.FUNCTIONS_EMULATOR === 'true') return process.env[name] ?? null;
  const hit = secretCache.get(name);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.value;
  let value: string | null = null;
  try {
    const project = process.env.GCLOUD_PROJECT ?? getApp().options.projectId;
    const token = await applicationDefault().getAccessToken();
    const res = await fetch(`https://secretmanager.googleapis.com/v1/projects/${project}/secrets/${name}/versions/latest:access`, {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    if (res.ok) {
      const body = (await res.json()) as { payload?: { data?: string } };
      const v = Buffer.from(body.payload?.data ?? '', 'base64').toString('utf8').trim();
      value = v && v !== 'unset' ? v : null;
    } else if (res.status !== 404) {
      logger.warn('secret read failed', { name, status: res.status });
    }
  } catch (e) {
    logger.warn('secret read failed', { name, e: String(e) });
  }
  secretCache.set(name, { value, at: Date.now() });
  return value;
}

// ---------------------------------------------------------------- sending

export interface SendResult {
  status: 'sent' | 'dry-run' | 'skipped' | 'failed';
  reason?: string;
  logId?: string;
}

/** WhatsApp number for a user (91XXXXXXXXXX), from their phone sign-in. */
async function waNumber(uid: string): Promise<string | null> {
  const phone = (await auth.getUser(uid).catch(() => null))?.phoneNumber ?? null;
  return phone && /^\+91[6-9]\d{9}$/.test(phone) ? phone.slice(1) : null;
}

/** 10-digit or +91 / 91 mobile → 91XXXXXXXXXX, or null. */
export function to91(phone: unknown): string | null {
  const d = String(phone ?? '').replace(/\D/g, '').replace(/^0+/, '');
  const ten = d.length === 12 && d.startsWith('91') ? d.slice(2) : d;
  return /^[6-9]\d{9}$/.test(ten) ? `91${ten}` : null;
}

/**
 * Someone without the app (website form or a WhatsApp chat): consent is kept per number in waContacts/{91XXXXXXXXXX}.
 * A signed-in user's own choice (users.whatsapp.optIn) always wins over this.
 */
export async function setContactConsent(wa: string, optIn: boolean, extra: Record<string, unknown> = {}) {
  await db.doc(`waContacts/${wa}`).set({
    optIn, [optIn ? 'optInAt' : 'optOutAt']: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), ...extra,
  }, { merge: true });
}

/** A user id, or just a phone number (website visitors, WhatsApp contacts). */
export type Target = string | { phone: string };

const clean = (s: string, max = 900) => s.replace(/[\n\r\t]+/g, ' ').replace(/ {5,}/g, '    ').trim().slice(0, max) || '-';

/**
 * Sends one template to one user if they agreed, the channel is on and the month's cap allows it.
 * Every attempt is logged in waMessages (admin can read it).
 */
export async function sendTemplate(
  target: Target,
  key: TemplateKey,
  params: string[],
  opts: { buttons?: string[]; type?: string } = {},
): Promise<SendResult> {
  const cfg = await loadWhatsapp();
  const t = TEMPLATES[key];
  const uid = typeof target === 'string' ? target : null;
  const to = uid ? await waNumber(uid) : to91(typeof target === 'string' ? null : target.phone);
  const own = uid ? (await db.doc(`users/${uid}`).get()).get('whatsapp.optIn') : undefined;
  const contact = to ? (await db.doc(`waContacts/${to}`).get()).get('optIn') : undefined;
  const consent = own === true || (own !== false && contact === true);
  const log = (status: SendResult['status'], extra: Record<string, unknown>) =>
    db.collection('waMessages').add({
      direction: 'out', userId: uid, template: t.name, category: t.category, type: opts.type ?? key,
      params, status, createdAt: FieldValue.serverTimestamp(), ...extra,
    });

  if (!consent) return { status: 'skipped', reason: 'no-consent' };
  if (!cfg.enabled) return { status: 'skipped', reason: 'disabled' };
  if (t.category === 'marketing' && !cfg.marketingEnabled) return { status: 'skipped', reason: 'marketing-off' };
  if (!to) return { status: 'skipped', reason: 'no-phone' };

  const cost = t.category === 'marketing' ? cfg.marketingCostInr : cfg.utilityCostInr;
  const usageRef = db.doc(`waUsage/${monthKey()}`);
  const allowed = await db.runTransaction(async (tx) => {
    const spent = Number((await tx.get(usageRef)).get('spentInr') ?? 0);
    if (spent + cost > cfg.monthlyCapInr) return false;
    tx.set(usageRef, { spentInr: FieldValue.increment(cost), [t.category]: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return true;
  });
  if (!allowed) {
    await log('skipped', { to, reason: 'monthly-cap' });
    return { status: 'skipped', reason: 'monthly-cap' };
  }

  const components: unknown[] = [];
  if (params.length) components.push({ type: 'body', parameters: params.map((p) => ({ type: 'text', text: clean(p) })) });
  (opts.buttons ?? []).forEach((payload, index) =>
    components.push({ type: 'button', sub_type: 'quick_reply', index: String(index), parameters: [{ type: 'payload', payload }] }));
  const body = {
    messaging_product: 'whatsapp', to, type: 'template',
    template: { name: t.name, language: { code: cfg.languageCode }, components },
  };

  const token = await readSecret('WHATSAPP_TOKEN');
  if (!token || !cfg.phoneNumberId) {
    const ref = await log('dry-run', { to, costInr: 0, reason: !token ? 'no-token' : 'no-phone-number-id' });
    await usageRef.set({ spentInr: FieldValue.increment(-cost) }, { merge: true });
    return { status: 'dry-run', reason: !token ? 'no-token' : 'no-phone-number-id', logId: ref.id };
  }
  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${cfg.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const out = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    if (!res.ok || !out.messages?.[0]?.id) {
      await usageRef.set({ spentInr: FieldValue.increment(-cost) }, { merge: true });
      const ref = await log('failed', { to, costInr: 0, reason: `${out.error?.code ?? res.status}: ${out.error?.message ?? 'send failed'}`.slice(0, 300) });
      return { status: 'failed', reason: out.error?.message, logId: ref.id };
    }
    const ref = await log('sent', { to, costInr: cost, wamid: out.messages[0].id });
    return { status: 'sent', logId: ref.id };
  } catch (e) {
    await usageRef.set({ spentInr: FieldValue.increment(-cost) }, { merge: true });
    const ref = await log('failed', { to, costInr: 0, reason: String(e).slice(0, 300) });
    return { status: 'failed', reason: String(e), logId: ref.id };
  }
}

/**
 * Free-form reply inside the 24-hour window after the person wrote to us (service message, no template).
 * With `buttons` it is an interactive message with up to 3 reply buttons ({id, title ≤ 20 chars}).
 */
async function sendText(to: string, text: string, uid: string | null, buttons: { id: string; title: string }[] = []) {
  const cfg = await loadWhatsapp();
  const token = await readSecret('WHATSAPP_TOKEN');
  let status: 'sent' | 'dry-run' | 'skipped' | 'failed' = !cfg.enabled ? 'skipped' : !token || !cfg.phoneNumberId ? 'dry-run' : 'sent';
  if (status === 'sent') {
    const payload = buttons.length
      ? { type: 'interactive', interactive: { type: 'button', body: { text }, action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: b })) } } }
      : { type: 'text', text: { body: text } };
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${cfg.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, ...payload }),
    }).catch(() => null);
    if (!res?.ok) {
      status = 'failed';
      logger.warn('reply failed', { status: res?.status });
    }
  }
  await db.collection('waMessages').add({
    direction: 'out', userId: uid, to, type: buttons.length ? 'menu' : 'reply', category: 'service', text,
    ...(buttons.length ? { params: buttons.map((b) => b.title) } : {}), status, createdAt: FieldValue.serverTimestamp(),
  });
}

// Every app notice also goes to WhatsApp (utility template), for users who agreed.
setNoticeHook((uid: string, n: Notice) => sendTemplate(uid, 'update', [n.title, n.body], { type: n.type }));

// ---------------------------------------------------------------- consent

const WELCOME_BUTTONS = ['BUY', 'SELL'];

/** The user says yes/no to WhatsApp messages (app prompt or profile switch). First yes → welcome message. */
export const setWhatsappOptIn = onCall(CALLABLE, async (req) => {
  const u = requireSignedIn(req);
  const { optIn } = (req.data ?? {}) as { optIn?: unknown };
  if (typeof optIn !== 'boolean') throw new HttpsError('invalid-argument', 'optIn must be true or false.');
  const ref = db.doc(`users/${u.uid}`);
  const before = (await ref.get()).get('whatsapp') ?? {};
  await ref.set({
    whatsapp: { ...before, optIn, [optIn ? 'optInAt' : 'optOutAt']: FieldValue.serverTimestamp(), source: 'app' },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  let welcome: SendResult | null = null;
  if (optIn && !before.welcomedAt) {
    welcome = await sendTemplate(u.uid, 'welcome', [], { buttons: WELCOME_BUTTONS });
    if (welcome.status === 'sent' || welcome.status === 'dry-run') {
      await ref.set({ whatsapp: { welcomedAt: FieldValue.serverTimestamp() } }, { merge: true });
    }
  }
  return { optIn, welcome: welcome?.status ?? null };
});

// ---------------------------------------------------------------- incoming messages (webhook)

const STOP_WORDS = ['stop', 'ఆపండి', 'unsubscribe', 'వద్దు'];

export const MENU = {
  text: 'నమస్తే 🙏 OnlineLand కు స్వాగతం!\nతెలంగాణలో చెక్ చేసిన భూములు, ప్లాట్లు, ఇళ్లు.\n\nమీరు ఏమి చేయాలనుకుంటున్నారు?',
  buttons: [
    { id: 'BUY', title: 'కొనాలి' },
    { id: 'SELL', title: 'అమ్మాలి' },
    { id: 'SERVICES', title: 'సేవలు' },
  ],
};

export const REPLIES = {
  buy: 'ధన్యవాదాలు 🙏 తెలంగాణలో చెక్ చేసిన భూములు, ప్లాట్లు, ఇళ్లు ఇక్కడ చూడండి: https://onlineland.in/te/properties\nమీకు ఏ ప్రాంతం, ఎంత బడ్జెట్ కావాలో ఇక్కడే రాయండి — మా టీమ్ కాల్ చేస్తుంది.',
  sell: 'ధన్యవాదాలు 🙏 మీ భూమి/ఇల్లు అమ్మడానికి OnlineLand యాప్‌లో "అమ్మండి" నొక్కండి — మొదటి listing ఉచితం. ఫోటోలు, వీడియో పెడితే త్వరగా అమ్ముడవుతుంది.\nలేదా ఊరు, విస్తీర్ణం, ధర ఇక్కడే రాయండి — మా టీమ్ కాల్ చేసి సహాయం చేస్తుంది.',
  services: 'మా సేవలు: డ్రోన్ వీడియో, పత్రాల పరిశీలన, సర్వే, రిజిస్ట్రేషన్ సహాయం, లోన్ సహాయం.\nవివరాలు: https://onlineland.in/te/services\nఏ సేవ కావాలో ఇక్కడే రాయండి.',
  subscribe: 'ప్రతి వారం కొత్త ఆస్తుల సమాచారం పంపమంటారా?',
  subscribed: 'సరే ✅ ప్రతి సోమవారం కొత్త ఆస్తుల సమాచారం పంపుతాం. ఆపాలంటే STOP అని పంపండి.',
  stop: 'సరే, ఇకపై OnlineLand నుండి WhatsApp మెసేజ్‌లు రావు. మళ్లీ కావాలంటే "Hi" అని పంపండి.',
  noted: 'ధన్యవాదాలు 🙏 మీ మెసేజ్ అందింది. మా టీమ్ త్వరలో కాల్ చేస్తుంది.',
} as const;

type Kind = 'buy' | 'sell' | 'services' | 'subscribe' | 'stop' | 'text';

/** Handles one parsed incoming message. Exported for tests. */
export async function handleIncoming(from: string, kind: Kind, text: string, name: string | null = null) {
  const user = await auth.getUserByPhoneNumber(`+${from}`).catch(() => null);
  const uid = user?.uid ?? null;
  const contactRef = db.doc(`waContacts/${from}`);
  const contact = (await contactRef.get()).data() ?? {};
  const lastMenu = (contact.lastMenuAt as Timestamp | undefined)?.toMillis() ?? 0;
  await db.collection('waMessages').add({
    direction: 'in', userId: uid, from, type: kind, text: text.slice(0, 1000), createdAt: FieldValue.serverTimestamp(),
  });
  await contactRef.set({ lastInboundAt: FieldValue.serverTimestamp(), ...(name ? { name } : {}), ...(uid ? { userId: uid } : {}) }, { merge: true });

  if (kind === 'stop') {
    await setContactConsent(from, false, { source: 'whatsapp' });
    if (uid) await db.doc(`users/${uid}`).set({ whatsapp: { optIn: false, optOutAt: FieldValue.serverTimestamp(), source: 'whatsapp' } }, { merge: true });
    await sendText(from, REPLIES.stop, uid);
    return;
  }
  if (kind === 'subscribe') {
    await setContactConsent(from, true, { source: 'whatsapp' });
    if (uid) await db.doc(`users/${uid}`).set({ whatsapp: { optIn: true, optInAt: FieldValue.serverTimestamp(), source: 'whatsapp' } }, { merge: true });
    await sendText(from, REPLIES.subscribed, uid);
    return;
  }
  if (kind === 'text') {
    // New chat (or quiet for a day): show the menu. Otherwise the message is for the team.
    if (Date.now() - lastMenu > DAY_MS) {
      await contactRef.set({ lastMenuAt: FieldValue.serverTimestamp() }, { merge: true });
      await sendText(from, MENU.text, uid, MENU.buttons);
    } else {
      await sendText(from, REPLIES.noted, uid);
    }
    await saveChatLead(from, uid, name, text);
    return;
  }
  // Button: కొనాలి / అమ్మాలి / సేవలు
  const interest = kind === 'services' ? 'services' : kind;
  await contactRef.set({ interest, interestAt: FieldValue.serverTimestamp() }, { merge: true });
  if (uid) await db.doc(`users/${uid}`).set({ whatsapp: { interest, interestAt: FieldValue.serverTimestamp() } }, { merge: true });
  await sendText(from, REPLIES[kind], uid);
  await saveChatLead(from, uid, name, `WhatsApp: ${({ buy: 'కొనాలి', sell: 'అమ్మాలి', services: 'సేవలు' } as const)[kind]}`);
  if (kind === 'buy' && contact.optIn !== true && contact.optIn !== false) {
    await sendText(from, REPLIES.subscribe, uid, [{ id: 'SUB', title: 'అవును, పంపండి' }]);
  }
}

/** One open WhatsApp lead per number per day (later messages are added to it). */
async function saveChatLead(from: string, uid: string | null, name: string | null, text: string) {
  const since = Timestamp.fromMillis(Date.now() - DAY_MS);
  const open = await db.collection('leads').where('phone', '==', from.slice(2)).where('channel', '==', 'whatsapp')
    .where('createdAt', '>=', since).limit(1).get();
  if (!open.empty) {
    const prev = String(open.docs[0]!.get('message') ?? '');
    await open.docs[0]!.ref.update({ message: `${prev}\n${text}`.slice(-1000), updatedAt: FieldValue.serverTimestamp() });
    return;
  }
  await db.collection('leads').add({
    propertyId: null, channel: 'whatsapp', name, phone: from.slice(2), message: text.slice(0, 1000),
    locale: 'te', userId: uid, stage: 'new', assignedAgentId: null, notes: 'WhatsApp chat', refId: null,
    createdAt: FieldValue.serverTimestamp(),
  });
}

export function classify(m: { type?: string; text?: { body?: string }; button?: { payload?: string; text?: string }; interactive?: { button_reply?: { id?: string; title?: string } } }) {
  const payload = (m.button?.payload ?? m.interactive?.button_reply?.id ?? '').toUpperCase();
  const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? '';
  const byPayload: Record<string, Kind> = { BUY: 'buy', SELL: 'sell', SERVICES: 'services', SUB: 'subscribe' };
  if (byPayload[payload]) return { kind: byPayload[payload]!, text };
  if (STOP_WORDS.includes(text.trim().toLowerCase())) return { kind: 'stop' as const, text };
  return { kind: 'text' as const, text };
}

/** Meta calls this URL: GET once to verify, POST for every incoming message and delivery status. */
export const whatsappWebhook = onRequest(async (req, res) => {
  if (req.method === 'GET') {
    const verify = await readSecret('WHATSAPP_VERIFY_TOKEN');
    if (verify && req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === verify) {
      res.status(200).send(String(req.query['hub.challenge'] ?? ''));
    } else {
      res.sendStatus(403);
    }
    return;
  }
  if (req.method !== 'POST') {
    res.sendStatus(405);
    return;
  }
  const appSecret = await readSecret('WHATSAPP_APP_SECRET');
  const sig = String(req.get('x-hub-signature-256') ?? '');
  if (process.env.FUNCTIONS_EMULATOR !== 'true') {
    const expected = appSecret ? `sha256=${createHmac('sha256', appSecret).update(req.rawBody).digest('hex')}` : '';
    if (!expected || sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      res.sendStatus(401);
      return;
    }
  }
  type Value = { contacts?: { wa_id?: string; profile?: { name?: string } }[]; messages?: { from: string }[]; statuses?: { id: string; status: string; errors?: { title?: string }[] }[] };
  const entries = (req.body?.entry ?? []) as { changes?: { value?: Value }[] }[];
  try {
    for (const e of entries) {
      for (const c of e.changes ?? []) {
        for (const m of c.value?.messages ?? []) {
          const { kind, text } = classify(m as Parameters<typeof classify>[0]);
          const name = c.value?.contacts?.find((x) => x.wa_id === m.from)?.profile?.name ?? null;
          await handleIncoming(m.from, kind, text, name ? name.slice(0, 80) : null);
        }
        for (const s of c.value?.statuses ?? []) {
          const hit = await db.collection('waMessages').where('wamid', '==', s.id).limit(1).get();
          if (!hit.empty) await hit.docs[0]!.ref.update({ delivery: s.status, ...(s.errors?.[0]?.title ? { reason: s.errors[0].title } : {}) });
        }
      }
    }
  } catch (err) {
    logger.error('webhook failed', { err: String(err) });
  }
  res.sendStatus(200);
});

// ---------------------------------------------------------------- weekly digest

/** New listings of the last 7 days → opted-in users who are buying (or have not said). */
export async function weeklyDigest(nowMs = Date.now()) {
  const cfg = await loadWhatsapp();
  if (!cfg.enabled || !cfg.weeklyDigest) return { sent: 0, reason: 'off' };
  const since = Timestamp.fromMillis(nowMs - 7 * DAY_MS);
  const fresh = await db.collection('properties').where('status', '==', 'approved').where('createdAt', '>=', since).count().get();
  const count = fresh.data().count;
  if (count === 0) return { sent: 0, reason: 'no-new-listings' };
  const users = await db.collection('users').where('whatsapp.optIn', '==', true).get();
  const contacts = await db.collection('waContacts').where('optIn', '==', true).get();
  const targets: Target[] = [];
  const seen = new Set<string>();
  for (const u of users.docs) {
    if (u.get('whatsapp.interest') === 'sell') continue;
    const n = await waNumber(u.id);
    if (n) seen.add(n);
    targets.push(u.id);
  }
  for (const c of contacts.docs) {
    if (seen.has(c.id) || c.get('interest') === 'sell' || c.get('userId')) continue;
    seen.add(c.id);
    targets.push({ phone: c.id });
  }
  let sent = 0;
  for (const target of targets) {
    const r = await sendTemplate(target, 'weekly', [String(count)]);
    if (r.status === 'sent' || r.status === 'dry-run') sent++;
    if (r.reason === 'monthly-cap') break;
  }
  return { sent, count };
}

export const weeklyWhatsapp = onSchedule({ schedule: 'every monday 10:00', timeZone: 'Asia/Kolkata' }, async () => {
  await weeklyDigest();
});

/** Admin: send the weekly message now, or a test update to yourself. */
export const runWhatsapp = onCall(CALLABLE, async (req) => {
  const a = requireAdmin(req);
  const { action } = (req.data ?? {}) as { action?: unknown };
  if (action === 'weekly') return weeklyDigest();
  if (action === 'test') return sendTemplate(a.uid, 'update', ['OnlineLand పరీక్ష ✅', 'WhatsApp మెసేజ్‌లు సరిగ్గా పని చేస్తున్నాయి.'], { type: 'test' });
  throw new HttpsError('invalid-argument', 'action must be "weekly" or "test".');
});
