/** Phase 10 — WhatsApp follow-ups. settings/whatsapp (admin edits; no secrets here). Mirrored in firebase/functions/src/whatsapp.ts. */
export interface WhatsappSettings {
  enabled: boolean;
  /** Meta → WhatsApp Manager → phone number ID (not secret). */
  phoneNumberId: string;
  /** Messages stop for the month once this much is spent (₹, incl. GST). */
  monthlyCapInr: number;
  marketingEnabled: boolean;
  weeklyDigest: boolean;
  languageCode: string;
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

/** waMessages/{id} — every WhatsApp message in or out (written only by Cloud Functions). */
export interface WaMessage<T = unknown> {
  direction: 'in' | 'out';
  userId: string | null;
  to?: string;
  from?: string;
  template?: string;
  category?: 'marketing' | 'utility' | 'service';
  type: string;
  params?: string[];
  text?: string;
  status?: 'sent' | 'dry-run' | 'skipped' | 'failed';
  reason?: string;
  delivery?: string;
  costInr?: number;
  createdAt: T;
}
