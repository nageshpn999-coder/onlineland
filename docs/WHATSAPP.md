# WhatsApp follow-ups (Phase 10)

Automatic WhatsApp messages from OnlineLand, sent through Meta's **WhatsApp Business Platform (Cloud API)**
directly (no BSP, no monthly fee — Meta charges per delivered message).

## What is sent

| When | Template | Category | Who |
| --- | --- | --- | --- |
| User says "yes" to WhatsApp updates (first time) | `ol_welcome` (buttons కొనాలి / అమ్మాలి) | Marketing | that user |
| Every app notice: enquiry received, site visit tomorrow, listing approved/rejected/expired, payment approved/rejected, service quoted, plan renewal, ✓ badge, new dealer lead | `ol_update` ({{1}} title, {{2}} text) | Utility | that user |
| Monday 10:00 IST, if listings were approved this week | `ol_weekly` ({{1}} count) | Marketing | opted-in users not marked "selling" |
| Website visitor ticks "WhatsApp లో updates పంపండి" on the enquiry / site-visit form | same `ol_update` (enquiry received, visit reminder) and `ol_weekly` — **no app needed** | Utility / Marketing | that number (`waContacts/{91…}`) |
| Someone writes to our number first ("Hi", from a QR code, poster or a click-to-WhatsApp ad) | menu with buttons **కొనాలి / అమ్మాలి / సేవలు** (free-form, no template) + a **lead** for the team | Service (24 h window) | that number |
| They tap కొనాలి / అమ్మాలి / సేవలు | the next step (properties link / how to post / services link); after కొనాలి: "ప్రతి వారం కొత్త ఆస్తులు పంపమంటారా? [అవును, పంపండి]" | Service | that number |
| They type more the same day | added to the same lead (one WhatsApp lead per number per day), "మా టీమ్ కాల్ చేస్తుంది" | Service | that number |
| User sends STOP / ఆపండి / వద్దు | WhatsApp turned off for them + confirmation | Service | that user |

Rules that keep the number safe:
- **Consent:** only people who said yes — app users who tapped "అవును, పంపండి" (asked once after login; switch in
  Profile; `users/{uid}.whatsapp.optIn`), website visitors who ticked the box (never pre-ticked), and chat contacts who
  tapped "అవును, పంపండి" (`waContacts/{91XXXXXXXXXX}.optIn`). A user's own app choice wins. Replies to someone who
  wrote to us first need no separate consent (24-hour service window).
- Every template has the footer "ఆపాలంటే STOP అని పంపండి".
- **Monthly cap** (admin → WhatsApp): sending stops for the month at the cap. Spend: `waUsage/{YYYY-MM}`.
- Everything in/out is logged in `waMessages` (admin → WhatsApp → log).
- Off by default. Without the token (or in the emulator) messages are logged as `dry-run` and nothing is sent.

**Get people to write first:** print a QR code of `https://wa.me/91XXXXXXXXXX?text=Hi` (the new number) on posters,
visiting cards and site boards, and use Meta "Click to WhatsApp" ads. Every chat becomes a lead with the menu.

Code: `firebase/functions/src/whatsapp.ts` (send, consent, webhook, weekly), notices copied via
`setNoticeHook` in `common.ts`, visit reminders + buyer enquiry notice in `revenue.ts`, admin page
`apps/admin/src/app/whatsapp`, app prompt `askWhatsapp` in `apps/android/lib/ui/login.dart`.

## Secrets (Google Cloud Secret Manager, project onlineland-prod / onlineland-dev)

The deploy workflow creates these once (placeholders) and lets the functions read only these three:

| Secret | Value |
| --- | --- |
| `WHATSAPP_TOKEN` | Permanent System User access token (Meta Business settings) |
| `WHATSAPP_APP_SECRET` | Meta app → Settings → Basic → App secret (checks webhook signatures) |
| `WHATSAPP_VERIFY_TOKEN` | Random value created by the workflow; copy it into Meta's webhook form |

Add a value: console.cloud.google.com/security/secret-manager?project=onlineland-prod → secret → **New version** →
paste → Add. Functions pick it up within 10 minutes; no redeploy needed. Never paste these in chat, code or Firestore.

## One-time setup (owner, on a laptop)

1. **Business verification** — business.facebook.com → OnlineLand Infra Private Limited (the same business as Meta
   Ads) → Security centre → Start verification (company documents). Needed for the display name and higher limits.
2. **Meta app** — developers.facebook.com → My apps → Create app → type **Business** → add product **WhatsApp** →
   choose the business.
3. **Phone number** — WhatsApp → API setup → Add phone number. Use a number that is **not** on the normal WhatsApp
   app (a new SIM is simplest). Display name: OnlineLand. Verify by SMS. Copy the **Phone number ID**.
4. **Payment method** — WhatsApp Manager → Settings → Payment methods → add a card (Meta bills messages).
5. **Permanent token** — Business settings → Users → System users → Add (Admin) → Assign assets: the app (full
   control) and the WhatsApp account → Generate token, permissions `whatsapp_business_messaging`,
   `whatsapp_business_management`, expiry **Never** → save as `WHATSAPP_TOKEN` in Secret Manager.
6. **App secret** — app → Settings → Basic → App secret → Show → save as `WHATSAPP_APP_SECRET`.
7. **Webhook** — WhatsApp → Configuration → Edit:
   - Callback URL: `https://asia-south1-onlineland-prod.cloudfunctions.net/whatsappWebhook`
   - Verify token: the value of `WHATSAPP_VERIFY_TOKEN` (Secret Manager → View secret value)
   - Verify and save → Webhook fields → subscribe **messages**.
8. **Templates** — WhatsApp Manager → Message templates → Create (language **Telugu**), exactly as below.
9. **Turn on** — admin → WhatsApp: paste the Phone number ID, set the monthly cap, tick "on", Save →
   "నాకు పరీక్ష మెసేజ్ పంపండి" (you must have said yes in the app first).

## Templates (create in WhatsApp Manager, language Telugu `te`)

### `ol_welcome` — Marketing
Body:
```
నమస్తే 🙏 OnlineLand కు స్వాగతం!
తెలంగాణలో చెక్ చేసిన వ్యవసాయ భూములు, ఓపెన్ ప్లాట్లు, ఇళ్లు — ఫోటోలు, వీడియోలతో ఒకే చోట.

మీరు ఏమి చేయాలనుకుంటున్నారు?
```
Footer: `ఆపాలంటే STOP అని పంపండి`
Buttons: Quick reply **కొనాలి**, Quick reply **అమ్మాలి** (in this order).

### `ol_update` — Utility
Body:
```
OnlineLand అప్‌డేట్:
*{{1}}*
{{2}}

వివరాలకు OnlineLand యాప్ తెరవండి.
```
Samples: {{1}} = `మీ enquiry అందింది ✅`, {{2}} = `OL-1005 గురించి మా టీమ్ త్వరలో మీకు కాల్ చేస్తుంది.`
Footer: `ఆపాలంటే STOP అని పంపండి`

### `ol_weekly` — Marketing
Body:
```
ఈ వారం OnlineLand లో {{1}} కొత్త ఆస్తులు వచ్చాయి 🏡
వ్యవసాయ భూములు, ప్లాట్లు, ఇళ్లు — ఫోటోలు, వీడియోలతో చూడండి.
```
Sample: {{1}} = `12`
Footer: `ఆపాలంటే STOP అని పంపండి`
Button: Visit website **ఆస్తులు చూడండి** → `https://onlineland.in/te/properties` (static).

If Meta moves `ol_update` to Marketing, keep it (it still works, at the marketing rate) or reword the samples to
sound like an account update.

## Cost (India, per delivered message, before 18% GST — Meta rate card, Jan 2026)

Marketing ≈ ₹0.86, Utility ≈ ₹0.115. Settings use ₹1.02 / ₹0.14 (GST included) to count spend against the cap.
Example: 1,000 new users a month ≈ ₹1,000 welcome + ₹4,000 weekly (4 weeks) + a few hundred for updates.
