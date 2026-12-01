/**
 * Phase 10 — WhatsApp follow-up messages (WhatsApp Business Platform, Cloud API, direct with Meta).
 *
 *  - Consent first: a user gets WhatsApp messages only after saying yes in the app (setWhatsappOptIn).
 *    Replying STOP (or ఆపండి) turns it off.
 *  - Welcome (marketing template ol_welcome, buttons "కొనాలి" / "అమ్మాలి") once, when they opt in.
 *  - Every app notice (listing approved, payment approved, plan renewal, enquiry received, visit reminder…)
 *    is copied to WhatsApp with the utility template ol_update ({{1}} title, {{2}} text).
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

const clean = (s: string, max = 900) => s.replace(/[\n\r\t]+/g, ' ').replace(/ {5,}/g, '    ').trim().slice(0, max) || '-';

/**
 * Sends one template to one user if they agreed, the channel is on and the month's cap allows it.
 * Every attempt is logged in waMessages (admin can read it).
 */
export async function sendTemplate(
  uid: string,
  key: TemplateKey,
  params: string[],
  opts: { buttons?: string[]; type?: string } = {},
): Promise<SendResult> {
  const cfg = await loadWhatsapp();
  const t = TEMPLATES[key];
  const user = (await db.doc(`users/${uid}`).get()).data();
  const consent = user?.whatsapp?.optIn === true;
  const log = (status: SendResult['status'], extra: Record<string, unknown>) =>
    db.collection('waMessages').add({
      direction: 'out', userId: uid, template: t.name, category: t.category, type: opts.type ?? key,
      params, status, createdAt: FieldValue.serverTimestamp(), ...extra,
    });

  if (!consent) return { status: 'skipped', reason: 'no-consent' };
  if (!cfg.enabled) return { status: 'skipped', reason: 'disabled' };
  if (t.category === 'marketing' && !cfg.marketingEnabled) return { status: 'skipped', reason: 'marketing-off' };
  const to = await waNumber(uid);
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

/** Free-form reply inside the 24-hour window after the user wrote to us (service message). */
async function sendText(to: string, text: string, uid: string | null) {
  const cfg = await loadWhatsapp();
  const token = await readSecret('WHATSAPP_TOKEN');
  const status = !cfg.enabled ? 'skipped' : !token || !cfg.phoneNumberId ? 'dry-run' : 'sent';
  if (status === 'sent') {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${cfg.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text } }),
    }).catch(() => null);
    if (!res?.ok) logger.warn('reply failed', { status: res?.status });
  }
  await db.collection('waMessages').add({
    direction: 'out', userId: uid, to, type: 'reply', category: 'service', text, status, createdAt: FieldValue.serverTimestamp(),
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

export const REPLIES = {
  buy: 'ధన్యవాదాలు 🙏 తెలంగాణలో చెక్ చేసిన భూములు, ప్లాట్లు, ఇళ్లు ఇక్కడ చూడండి: https://onlineland.in/te/properties\nమీకు ఏ ప్రాంతం, ఎంత బడ్జెట్ కావాలో ఇక్కడే రాయండి — మా టీమ్ కాల్ చేస్తుంది.',
  sell: 'ధన్యవాదాలు 🙏 మీ భూమి/ఇల్లు అమ్మడానికి OnlineLand యాప్‌లో "అమ్మండి" నొక్కండి — మొదటి listing ఉచితం. ఫోటోలు, వీడియో పెడితే త్వరగా అమ్ముడవుతుంది.\nసహాయం కావాలంటే ఇక్కడే రాయండి.',
  stop: 'సరే, ఇకపై OnlineLand నుండి WhatsApp మెసేజ్‌లు రావు. మళ్లీ కావాలంటే యాప్‌లో ప్రొఫైల్ → WhatsApp updates ఆన్ చేయండి.',
} as const;

/** Handles one parsed incoming message. Exported for tests. */
export async function handleIncoming(from: string, kind: 'buy' | 'sell' | 'stop' | 'text', text: string) {
  const user = await auth.getUserByPhoneNumber(`+${from}`).catch(() => null);
  const uid = user?.uid ?? null;
  await db.collection('waMessages').add({
    direction: 'in', userId: uid, from, type: kind, text: text.slice(0, 1000), createdAt: FieldValue.serverTimestamp(),
  });
  if (kind === 'text') {
    // A person types to us: the 24-hour window is open; the team answers from the admin log / WhatsApp Manager.
    await db.collection('leads').add({
      propertyId: null, channel: 'whatsapp', name: user?.displayName ?? null, phone: from.slice(2), message: text.slice(0, 1000),
      locale: 'te', userId: uid, stage: 'new', assignedAgentId: null, notes: 'WhatsApp reply', createdAt: FieldValue.serverTimestamp(),
    });
    return;
  }
  if (uid) {
    await db.doc(`users/${uid}`).set(kind === 'stop'
      ? { whatsapp: { optIn: false, optOutAt: FieldValue.serverTimestamp(), source: 'whatsapp' } }
      : { whatsapp: { interest: kind, interestAt: FieldValue.serverTimestamp() } }, { merge: true });
  }
  await sendText(from, REPLIES[kind], uid);
}

export function classify(m: { type?: string; text?: { body?: string }; button?: { payload?: string; text?: string }; interactive?: { button_reply?: { id?: string; title?: string } } }) {
  const payload = (m.button?.payload ?? m.interactive?.button_reply?.id ?? '').toUpperCase();
  const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? '';
  if (payload === 'BUY') return { kind: 'buy' as const, text };
  if (payload === 'SELL') return { kind: 'sell' as const, text };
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
  type Value = { messages?: { from: string }[]; statuses?: { id: string; status: string; errors?: { title?: string }[] }[] };
  const entries = (req.body?.entry ?? []) as { changes?: { value?: Value }[] }[];
  try {
    for (const e of entries) {
      for (const c of e.changes ?? []) {
        for (const m of c.value?.messages ?? []) {
          const { kind, text } = classify(m as Parameters<typeof classify>[0]);
          await handleIncoming(m.from, kind, text);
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
  let sent = 0;
  for (const u of users.docs) {
    if (u.get('whatsapp.interest') === 'sell') continue;
    const r = await sendTemplate(u.id, 'weekly', [String(count)]);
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
