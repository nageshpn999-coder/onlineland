import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { createTestEnv, newLead, newListing, newPayment, newServiceRequest, newSiteVisit, storedListing } from './helpers';

let env: RulesTestEnvironment;

const visitor = () => env.unauthenticatedContext().firestore();
const as = (uid: string, role: string) => env.authenticatedContext(uid, { role }).firestore();

beforeAll(async () => {
  env = await createTestEnv();
});
afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'properties/p-approved'), storedListing('owner1', { status: 'approved', code: 'OL-1001' }));
    await setDoc(doc(db, 'properties/p-pending'), storedListing('owner1'));
    await setDoc(doc(db, 'properties/p-approved/media/m1'), { storagePath: 'properties/p-approved/a.jpg', order: 0, isCover: true, createdAt: Timestamp.now() });
    await setDoc(doc(db, 'properties/p-pending/media/m1'), { storagePath: 'properties/p-pending/a.jpg', order: 0, isCover: true, createdAt: Timestamp.now() });
    await setDoc(doc(db, 'properties/p-approved/private/contact'), { ownerName: 'Owner', ownerPhone: '9123456780', address: null, commissionTerms: null });
    await setDoc(doc(db, 'users/buyer1'), { name: 'Buyer', role: 'buyer', language: 'te', status: 'active', phone: null, email: null, createdAt: Timestamp.now() });
    await setDoc(doc(db, 'leads/lead1'), { ...newLead(), createdAt: Timestamp.now(), assignedAgentId: 'agent1' });
    await setDoc(doc(db, 'siteVisits/v1'), { ...newSiteVisit(), createdAt: Timestamp.now(), agentId: 'agent1' });
    await setDoc(doc(db, 'locations/narayanpet'), { name: { te: 'నారాయణపేట', en: 'Narayanpet' }, level: 'district', parentId: null });
    await setDoc(doc(db, 'subscriptions/s1'), { dealerId: 'dealer1', planId: 'basic', status: 'active' });
    const future = Timestamp.fromMillis(Date.now() + 10 * 86_400_000);
    const past = Timestamp.fromMillis(Date.now() - 86_400_000);
    await setDoc(doc(db, 'dealers/owner1'), { name: 'Ravi', phone: '9123456780', verified: true, planId: 'basic', validUntil: future, ownContact: true, dealerPage: false, featuredSlots: 0, featuredUsed: 0, updatedAt: Timestamp.now() });
    await setDoc(doc(db, 'dealers/lapsed1'), { name: 'Old', phone: null, verified: false, planId: 'basic', validUntil: past, ownContact: true, dealerPage: false, featuredSlots: 0, featuredUsed: 0, updatedAt: Timestamp.now() });
    await setDoc(doc(db, 'properties/p-lapsed'), storedListing('lapsed1', { status: 'approved', code: 'OL-1002' }));
    await setDoc(doc(db, 'leads/ref1'), { ...newLead(), createdAt: Timestamp.now(), refId: 'owner1' });
    await setDoc(doc(db, 'leads/ref2'), { ...newLead({ propertyId: 'p-lapsed' }), createdAt: Timestamp.now(), refId: 'lapsed1' });
    await setDoc(doc(db, 'propertyStats/p-approved'), { views: 3, shares: 1, leads: 1 });
    await setDoc(doc(db, 'paymentRequests/pay1'), { ...newPayment('buyer1'), createdAt: Timestamp.now() });
    await setDoc(doc(db, 'serviceRequests/sr-quoted'), { ...newServiceRequest({ userId: 'buyer1', status: 'quoted', quotedInr: 2999 }), createdAt: Timestamp.now() });
    await setDoc(doc(db, 'serviceRequests/sr-new'), { ...newServiceRequest({ userId: 'buyer1', serviceId: 'survey' }), createdAt: Timestamp.now() });
    await setDoc(doc(db, 'auditLogs/a1'), { actorId: 'admin1', action: 'test', target: 'x', before: null, after: null, at: Timestamp.now() });
  });
});

describe('properties: reading', () => {
  it('visitor can read an approved listing', () => assertSucceeds(getDoc(doc(visitor(), 'properties/p-approved'))));
  it('visitor cannot read a pending listing', () => assertFails(getDoc(doc(visitor(), 'properties/p-pending'))));
  it('visitor can list approved listings', () =>
    assertSucceeds(getDocs(query(collection(visitor(), 'properties'), where('status', '==', 'approved')))));
  it('visitor cannot list all listings', () => assertFails(getDocs(collection(visitor(), 'properties'))));
  it('owner can read their own pending listing', () => assertSucceeds(getDoc(doc(as('owner1', 'owner'), 'properties/p-pending'))));
  it('another owner cannot read it', () => assertFails(getDoc(doc(as('owner2', 'owner'), 'properties/p-pending'))));
  it('admin and agent can read pending listings', async () => {
    await assertSucceeds(getDoc(doc(as('admin1', 'admin'), 'properties/p-pending')));
    await assertSucceeds(getDoc(doc(as('agent1', 'agent'), 'properties/p-pending')));
  });
  it('visitor can read photos of an approved listing only', async () => {
    await assertSucceeds(getDoc(doc(visitor(), 'properties/p-approved/media/m1')));
    await assertFails(getDoc(doc(visitor(), 'properties/p-pending/media/m1')));
  });
});

describe('listing media: photos, video, YouTube', () => {
  const owner = () => as('owner1', 'owner');
  const base = { order: 1, isCover: false, createdAt: serverTimestamp() };
  it('owner adds a video with poster and duration', () =>
    assertSucceeds(setDoc(doc(owner(), 'properties/p-pending/media/v1'), {
      ...base, type: 'video', storagePath: 'properties/p-pending/videos/a.mp4', posterPath: 'properties/p-pending/videos/a.jpg', durationSec: 95,
    })));
  it('owner adds a YouTube link', () =>
    assertSucceeds(setDoc(doc(owner(), 'properties/p-pending/media/y1'), { ...base, type: 'youtube', storagePath: null, youtubeId: 'dQw4w9WgXcQ' })));
  it('old-style photo docs (no type) still work', () =>
    assertSucceeds(setDoc(doc(owner(), 'properties/p-pending/media/p2'), { ...base, storagePath: 'properties/p-pending/b.jpg' })));
  it('rejects bad videos and links', async () => {
    const o = owner();
    await assertFails(setDoc(doc(o, 'properties/p-pending/media/b1'), { ...base, type: 'video', storagePath: 'properties/p-pending/videos/a.mp4', durationSec: 600 })); // too long
    await assertFails(setDoc(doc(o, 'properties/p-pending/media/b2'), { ...base, type: 'video', storagePath: 'properties/p-pending/a.mp4', durationSec: 30 })); // not in videos/
    await assertFails(setDoc(doc(o, 'properties/p-pending/media/b3'), { ...base, type: 'video', storagePath: 'properties/other/videos/a.mp4', durationSec: 30 })); // other listing
    await assertFails(setDoc(doc(o, 'properties/p-pending/media/b4'), { ...base, isCover: true, type: 'video', storagePath: 'properties/p-pending/videos/a.mp4', durationSec: 30 }));
    await assertFails(setDoc(doc(o, 'properties/p-pending/media/b5'), { ...base, type: 'youtube', storagePath: null, youtubeId: 'not-an-id' }));
    await assertFails(setDoc(doc(o, 'properties/p-pending/media/b6'), { ...base, type: 'gif', storagePath: 'properties/p-pending/a.gif' }));
    await assertFails(setDoc(doc(as('owner2', 'owner'), 'properties/p-pending/media/b7'), { ...base, type: 'youtube', storagePath: null, youtubeId: 'dQw4w9WgXcQ' }));
  });
});

describe('properties: creating', () => {
  it('owner creates a pending listing', () =>
    assertSucceeds(setDoc(doc(as('owner1', 'owner'), 'properties/new1'), newListing('owner1'))));
  it('dealer creates a listing with source "dealer"', () =>
    assertSucceeds(setDoc(doc(as('dealer1', 'dealer'), 'properties/new1'), newListing('dealer1', { source: 'dealer' }))));
  it('buyer cannot post (must become owner first)', () =>
    assertFails(setDoc(doc(as('buyer1', 'buyer'), 'properties/new1'), newListing('buyer1'))));
  it('visitor cannot post', () => assertFails(setDoc(doc(visitor(), 'properties/new1'), newListing('x'))));
  it('cannot publish directly as approved', () =>
    assertFails(setDoc(doc(as('owner1', 'owner'), 'properties/new1'), newListing('owner1', { status: 'approved' }))));
  it('cannot mark itself featured', () =>
    assertFails(setDoc(doc(as('owner1', 'owner'), 'properties/new1'), newListing('owner1', { isFeatured: true }))));
  it('cannot create a listing for someone else', () =>
    assertFails(setDoc(doc(as('owner1', 'owner'), 'properties/new1'), newListing('owner2'))));
  it('owner cannot claim dealer source', () =>
    assertFails(setDoc(doc(as('owner1', 'owner'), 'properties/new1'), newListing('owner1', { source: 'dealer' }))));
  it('cannot set a code or verified documents', async () => {
    await assertFails(setDoc(doc(as('owner1', 'owner'), 'properties/new1'), newListing('owner1', { code: 'OL-1' })));
    await assertFails(setDoc(doc(as('owner1', 'owner'), 'properties/new1'), newListing('owner1', { docsVerified: true })));
  });
  it('rejects invalid data', async () => {
    const db = as('owner1', 'owner');
    await assertFails(setDoc(doc(db, 'properties/n'), newListing('owner1', { price: -5 })));
    await assertFails(setDoc(doc(db, 'properties/n'), newListing('owner1', { category: 'castle' })));
    await assertFails(setDoc(doc(db, 'properties/n'), newListing('owner1', { title: { te: '', en: '' } })));
    await assertFails(setDoc(doc(db, 'properties/n'), newListing('owner1', { photoCount: 50 })));
    await assertFails(setDoc(doc(db, 'properties/n'), newListing('owner1', { extra: 'field' })));
  });
});

describe('properties: editing', () => {
  it('owner edits a pending listing', () =>
    assertSucceeds(updateDoc(doc(as('owner1', 'owner'), 'properties/p-pending'), { price: 1_500_000, updatedAt: serverTimestamp() })));
  it('owner cannot approve their own listing', () =>
    assertFails(updateDoc(doc(as('owner1', 'owner'), 'properties/p-pending'), { status: 'approved', updatedAt: serverTimestamp() })));
  it('editing an approved listing must send it back to review', async () => {
    const db = as('owner1', 'owner');
    await assertFails(updateDoc(doc(db, 'properties/p-approved'), { price: 1, updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(db, 'properties/p-approved'), { price: 1_300_000, status: 'pending', updatedAt: serverTimestamp() }));
  });
  it('owner marks an approved listing as sold', () =>
    assertSucceeds(updateDoc(doc(as('owner1', 'owner'), 'properties/p-approved'), { status: 'sold', updatedAt: serverTimestamp() })));
  it('owner cannot make it featured', () =>
    assertFails(updateDoc(doc(as('owner1', 'owner'), 'properties/p-pending'), { isFeatured: true, updatedAt: serverTimestamp() })));
  it('another user cannot edit it', () =>
    assertFails(updateDoc(doc(as('owner2', 'owner'), 'properties/p-pending'), { price: 1, status: 'pending', updatedAt: serverTimestamp() })));
  it('admin can edit anything', () =>
    assertSucceeds(updateDoc(doc(as('admin1', 'admin'), 'properties/p-pending'), { isFeatured: true })));
  it('owner deletes a pending listing but not an approved one', async () => {
    const db = as('owner1', 'owner');
    await assertSucceeds(deleteDoc(doc(db, 'properties/p-pending')));
    await assertFails(deleteDoc(doc(db, 'properties/p-approved')));
  });
});

describe("owner's private contact (D3)", () => {
  it('visitor, buyer, other owner and agent cannot read it', async () => {
    await assertFails(getDoc(doc(visitor(), 'properties/p-approved/private/contact')));
    await assertFails(getDoc(doc(as('buyer1', 'buyer'), 'properties/p-approved/private/contact')));
    await assertFails(getDoc(doc(as('owner2', 'owner'), 'properties/p-approved/private/contact')));
    await assertFails(getDoc(doc(as('agent1', 'agent'), 'properties/p-approved/private/contact')));
  });
  it('listing owner and admin can read it', async () => {
    await assertSucceeds(getDoc(doc(as('owner1', 'owner'), 'properties/p-approved/private/contact')));
    await assertSucceeds(getDoc(doc(as('admin1', 'admin'), 'properties/p-approved/private/contact')));
  });
  it('owner saves contact with a valid mobile number only', async () => {
    const db = as('owner1', 'owner');
    const base = { ownerName: 'Owner', address: null, commissionTerms: null };
    await assertSucceeds(setDoc(doc(db, 'properties/p-pending/private/contact'), { ...base, ownerPhone: '9123456780' }));
    await assertFails(setDoc(doc(db, 'properties/p-pending/private/contact'), { ...base, ownerPhone: '12345' }));
  });
});

describe('users', () => {
  it('user reads own profile; others cannot', async () => {
    await assertSucceeds(getDoc(doc(as('buyer1', 'buyer'), 'users/buyer1')));
    await assertFails(getDoc(doc(as('buyer2', 'buyer'), 'users/buyer1')));
    await assertFails(getDoc(doc(visitor(), 'users/buyer1')));
  });
  it('user changes name and language', () =>
    assertSucceeds(updateDoc(doc(as('buyer1', 'buyer'), 'users/buyer1'), { name: 'రవి', language: 'en', updatedAt: serverTimestamp() })));
  it('user cannot change their own role', () =>
    assertFails(updateDoc(doc(as('buyer1', 'buyer'), 'users/buyer1'), { role: 'admin', updatedAt: serverTimestamp() })));
  it('profile is created by the Cloud Function, not the client', () =>
    assertFails(setDoc(doc(as('new1', 'buyer'), 'users/new1'), { name: 'x', role: 'buyer' })));
  it('favorites are private to their owner', async () => {
    await assertSucceeds(setDoc(doc(as('buyer1', 'buyer'), 'users/buyer1/favorites/p-approved'), { savedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(as('buyer1', 'buyer'), 'users/buyer1/favorites/p-approved')));
    await assertFails(getDoc(doc(as('buyer2', 'buyer'), 'users/buyer1/favorites/p-approved')));
    await assertFails(setDoc(doc(as('buyer2', 'buyer'), 'users/buyer1/favorites/x'), { savedAt: serverTimestamp() }));
  });
  it('lets a user register only their own device tokens', async () => {
    const me = as('buyer1', 'buyer');
    const good = { token: 'tok-abc', platform: 'android', updatedAt: serverTimestamp() };
    await assertSucceeds(setDoc(doc(me, 'users/buyer1/devices/tok-abc'), good));
    await assertSucceeds(getDoc(doc(me, 'users/buyer1/devices/tok-abc')));
    await assertSucceeds(deleteDoc(doc(me, 'users/buyer1/devices/tok-abc')));
    await assertFails(setDoc(doc(as('buyer2', 'buyer'), 'users/buyer1/devices/tok-x'), { ...good, token: 'tok-x' }));
    await assertFails(getDoc(doc(as('buyer2', 'buyer'), 'users/buyer1/devices/tok-abc')));
    await assertFails(setDoc(doc(me, 'users/buyer1/devices/tok-abc'), { ...good, token: 'other' }));
    await assertFails(setDoc(doc(me, 'users/buyer1/devices/tok-abc'), { ...good, role: 'admin' }));
    await assertFails(setDoc(doc(me, 'users/buyer1/devices/tok-abc'), { ...good, platform: 'pc' }));
    await assertFails(setDoc(doc(visitor(), 'users/buyer1/devices/tok-abc'), good));
  });
});

describe('leads (enquiries)', () => {
  it('visitor sends an enquiry without login', () => assertSucceeds(setDoc(doc(visitor(), 'leads/n1'), newLead())));
  it('enquiry may carry a ticked WhatsApp consent, never false or other values', async () => {
    await assertSucceeds(setDoc(doc(visitor(), 'leads/wa1'), newLead({ whatsappOptIn: true })));
    await assertFails(setDoc(doc(visitor(), 'leads/wa2'), newLead({ whatsappOptIn: false })));
    await assertFails(setDoc(doc(visitor(), 'leads/wa3'), newLead({ whatsappOptIn: 'yes' })));
  });
  it('WhatsApp click without phone number is allowed', () =>
    assertSucceeds(setDoc(doc(visitor(), 'leads/n1'), newLead({ channel: 'whatsapp', phone: null, name: null, message: null }))));
  it('form enquiry needs a valid 10-digit mobile', async () => {
    await assertFails(setDoc(doc(visitor(), 'leads/n1'), newLead({ phone: null })));
    await assertFails(setDoc(doc(visitor(), 'leads/n2'), newLead({ phone: '1234567890' })));
  });
  it('cannot pre-assign an agent or set the stage', async () => {
    await assertFails(setDoc(doc(visitor(), 'leads/n1'), newLead({ assignedAgentId: 'agent1' })));
    await assertFails(setDoc(doc(visitor(), 'leads/n2'), newLead({ stage: 'won' })));
  });
  it('signed-in user must tag the enquiry with their own uid', async () => {
    await assertSucceeds(setDoc(doc(as('buyer1', 'buyer'), 'leads/n1'), newLead({ userId: 'buyer1' })));
    await assertFails(setDoc(doc(as('buyer1', 'buyer'), 'leads/n2'), newLead({ userId: 'someone' })));
  });
  it('visitors and other agents cannot read leads', async () => {
    await assertFails(getDoc(doc(visitor(), 'leads/lead1')));
    await assertFails(getDoc(doc(as('agent2', 'agent'), 'leads/lead1')));
    await assertFails(getDocs(collection(as('buyer1', 'buyer'), 'leads')));
  });
  it('assigned agent reads and updates the stage only', async () => {
    const db = as('agent1', 'agent');
    await assertSucceeds(getDoc(doc(db, 'leads/lead1')));
    await assertSucceeds(updateDoc(doc(db, 'leads/lead1'), { stage: 'contacted', notes: 'Called', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'leads/lead1'), { assignedAgentId: 'agent2', updatedAt: serverTimestamp() }));
  });
  it('agent lists only their own leads', async () => {
    await assertSucceeds(getDocs(query(collection(as('agent1', 'agent'), 'leads'), where('assignedAgentId', '==', 'agent1'))));
    await assertFails(getDocs(collection(as('agent1', 'agent'), 'leads')));
  });
  it('admin reads all leads', () => assertSucceeds(getDocs(collection(as('admin1', 'admin'), 'leads'))));
});

describe('site visits', () => {
  it('visitor books a visit', () => assertSucceeds(setDoc(doc(visitor(), 'siteVisits/n1'), newSiteVisit())));
  it('booking needs a valid date, slot and mobile', async () => {
    await assertFails(setDoc(doc(visitor(), 'siteVisits/n1'), newSiteVisit({ date: 'tomorrow' })));
    await assertFails(setDoc(doc(visitor(), 'siteVisits/n2'), newSiteVisit({ slot: 'midnight' })));
    await assertFails(setDoc(doc(visitor(), 'siteVisits/n3'), newSiteVisit({ phone: '555' })));
    await assertFails(setDoc(doc(visitor(), 'siteVisits/n4'), newSiteVisit({ status: 'confirmed' })));
  });
  it('assigned agent confirms; others cannot read', async () => {
    await assertSucceeds(updateDoc(doc(as('agent1', 'agent'), 'siteVisits/v1'), { status: 'confirmed', updatedAt: serverTimestamp() }));
    await assertFails(getDoc(doc(as('agent2', 'agent'), 'siteVisits/v1')));
    await assertFails(getDoc(doc(visitor(), 'siteVisits/v1')));
  });
});

describe('dealer share links and leads (D7)', () => {
  it('visitor sends an enquiry tagged with the listing owner', () =>
    assertSucceeds(setDoc(doc(visitor(), 'leads/n-ref'), newLead({ refId: 'owner1' }))));
  it('refId must be the owner of that listing', async () => {
    await assertFails(setDoc(doc(visitor(), 'leads/n-ref'), newLead({ refId: 'someone-else' })));
    await assertFails(setDoc(doc(visitor(), 'leads/n-ref'), newLead({ propertyId: null, refId: 'owner1' })));
  });
  it('dealer with an active plan reads leads from their own links', () =>
    assertSucceeds(getDoc(doc(as('owner1', 'owner'), 'leads/ref1'))));
  it('dealer cannot read other leads, or after the plan ends', async () => {
    await assertFails(getDoc(doc(as('owner1', 'owner'), 'leads/lead1')));
    await assertFails(getDoc(doc(as('lapsed1', 'dealer'), 'leads/ref2')));
  });
  it('dealer lists their own leads', () =>
    assertSucceeds(getDocs(query(collection(as('owner1', 'dealer'), 'leads'), where('refId', '==', 'owner1')))));
  it('dealer cannot edit a lead', () =>
    assertFails(updateDoc(doc(as('owner1', 'dealer'), 'leads/ref1'), { stage: 'won' })));
  it('dealer cards are public and read-only', async () => {
    await assertSucceeds(getDoc(doc(visitor(), 'dealers/owner1')));
    await assertFails(setDoc(doc(as('owner1', 'dealer'), 'dealers/owner1'), { verified: true }));
  });
  it('listing stats: owner and staff only, never written by clients', async () => {
    await assertSucceeds(getDoc(doc(as('owner1', 'owner'), 'propertyStats/p-approved')));
    await assertSucceeds(getDoc(doc(as('agent1', 'agent'), 'propertyStats/p-approved')));
    await assertFails(getDoc(doc(as('owner2', 'owner'), 'propertyStats/p-approved')));
    await assertFails(setDoc(doc(as('owner1', 'owner'), 'propertyStats/p-approved'), { views: 9999 }));
  });
});

describe('payments (manual UPI)', () => {
  it('user records a plan payment with their UTR', () =>
    assertSucceeds(setDoc(doc(as('buyer1', 'buyer'), 'paymentRequests/n1'), newPayment('buyer1'))));
  it('owner pays for featured / an extra listing of their own property', async () => {
    await assertSucceeds(setDoc(doc(as('owner1', 'owner'), 'paymentRequests/n2'), newPayment('owner1', { kind: 'featured', planId: null, propertyId: 'p-approved', amountInr: 199 })));
    await assertSucceeds(setDoc(doc(as('owner1', 'owner'), 'paymentRequests/n3'), newPayment('owner1', { kind: 'listing', planId: null, propertyId: 'p-pending', amountInr: 199 })));
  });
  it('cannot pay for someone else’s property', () =>
    assertFails(setDoc(doc(as('owner2', 'owner'), 'paymentRequests/n4'), newPayment('owner2', { kind: 'featured', planId: null, propertyId: 'p-approved', amountInr: 199 }))));
  it('rejects bad UTR, other user, pre-approved status, unknown plan', async () => {
    const me = as('buyer1', 'buyer');
    await assertFails(setDoc(doc(me, 'paymentRequests/b1'), newPayment('buyer1', { utr: '12345' })));
    await assertFails(setDoc(doc(me, 'paymentRequests/b2'), newPayment('buyer2')));
    await assertFails(setDoc(doc(me, 'paymentRequests/b3'), newPayment('buyer1', { status: 'approved' })));
    await assertFails(setDoc(doc(me, 'paymentRequests/b4'), newPayment('buyer1', { planId: 'free' })));
    await assertFails(setDoc(doc(visitor(), 'paymentRequests/b5'), newPayment('buyer1')));
  });
  it('user reads own payments; cannot change them; admin reads all', async () => {
    await assertSucceeds(getDoc(doc(as('buyer1', 'buyer'), 'paymentRequests/pay1')));
    await assertFails(getDoc(doc(as('buyer2', 'buyer'), 'paymentRequests/pay1')));
    await assertFails(updateDoc(doc(as('buyer1', 'buyer'), 'paymentRequests/pay1'), { status: 'approved' }));
    await assertSucceeds(getDoc(doc(as('admin1', 'admin'), 'paymentRequests/pay1')));
    await assertFails(updateDoc(doc(as('admin1', 'admin'), 'paymentRequests/pay1'), { status: 'approved' }));
  });
});

describe('Phase 9: how an owner sells', () => {
  const now = serverTimestamp();
  it('owner chooses "self" or "assisted" when posting, with the time recorded', async () => {
    await assertSucceeds(setDoc(doc(as('owner1', 'owner'), 'properties/s1'), newListing('owner1', { saleMode: 'assisted', saleModeAt: now })));
    await assertSucceeds(setDoc(doc(as('owner1', 'owner'), 'properties/s2'), newListing('owner1', { saleMode: 'self', saleModeAt: now })));
    await assertSucceeds(setDoc(doc(as('owner1', 'owner'), 'properties/s3'), newListing('owner1'))); // older apps: no choice
  });
  it('the choice needs its time; dealers cannot choose; unknown modes are refused', async () => {
    await assertFails(setDoc(doc(as('owner1', 'owner'), 'properties/s4'), newListing('owner1', { saleMode: 'assisted' })));
    await assertFails(setDoc(doc(as('dealer1', 'dealer'), 'properties/s5'), newListing('dealer1', { source: 'dealer', saleMode: 'assisted', saleModeAt: now })));
    await assertFails(setDoc(doc(as('owner1', 'owner'), 'properties/s6'), newListing('owner1', { saleMode: 'free', saleModeAt: now })));
  });
  it('owner changes it later without a new review; others cannot', async () => {
    await assertSucceeds(updateDoc(doc(as('owner1', 'owner'), 'properties/p-approved'), { saleMode: 'assisted', saleModeAt: now, updatedAt: now }));
    await assertFails(updateDoc(doc(as('owner2', 'owner'), 'properties/p-approved'), { saleMode: 'assisted', saleModeAt: now, updatedAt: now }));
    await assertFails(updateDoc(doc(as('owner1', 'owner'), 'properties/p-approved'), { saleMode: 'assisted', saleModeAt: now, updatedAt: now, isFeatured: true }));
  });
});

describe('Phase 9: service requests', () => {
  it('visitor asks for a service without login', () =>
    assertSucceeds(setDoc(doc(visitor(), 'serviceRequests/n1'), newServiceRequest())));
  it('signed-in user tags it with their own uid', async () => {
    await assertSucceeds(setDoc(doc(as('buyer1', 'buyer'), 'serviceRequests/n2'), newServiceRequest({ userId: 'buyer1' })));
    await assertFails(setDoc(doc(as('buyer1', 'buyer'), 'serviceRequests/n3'), newServiceRequest({ userId: 'buyer2' })));
  });
  it('rejects a set price, unknown service, bad phone, non-new status', async () => {
    await assertFails(setDoc(doc(visitor(), 'serviceRequests/b1'), newServiceRequest({ quotedInr: 1 })));
    await assertFails(setDoc(doc(visitor(), 'serviceRequests/b2'), newServiceRequest({ serviceId: 'astrology' })));
    await assertFails(setDoc(doc(visitor(), 'serviceRequests/b3'), newServiceRequest({ phone: '12345' })));
    await assertFails(setDoc(doc(visitor(), 'serviceRequests/b4'), newServiceRequest({ status: 'paid' })));
  });
  it('customer reads own requests and may cancel; cannot set a price; admin does everything', async () => {
    await assertSucceeds(getDoc(doc(as('buyer1', 'buyer'), 'serviceRequests/sr-new')));
    await assertFails(getDoc(doc(as('buyer2', 'buyer'), 'serviceRequests/sr-new')));
    await assertFails(getDoc(doc(visitor(), 'serviceRequests/sr-new')));
    await assertFails(updateDoc(doc(as('buyer1', 'buyer'), 'serviceRequests/sr-new'), { status: 'quoted', quotedInr: 1, updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as('buyer1', 'buyer'), 'serviceRequests/sr-new'), { status: 'cancelled', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as('admin1', 'admin'), 'serviceRequests/sr-quoted'), { status: 'done' }));
    await assertSucceeds(getDocs(collection(as('admin1', 'admin'), 'serviceRequests')));
  });
  it('customer pays a quoted request of their own only', async () => {
    const pay = (uid: string, sr: string) => newPayment(uid, { kind: 'service', planId: null, serviceRequestId: sr, amountInr: 2999 });
    await assertSucceeds(setDoc(doc(as('buyer1', 'buyer'), 'paymentRequests/s1'), pay('buyer1', 'sr-quoted')));
    await assertFails(setDoc(doc(as('buyer1', 'buyer'), 'paymentRequests/s2'), pay('buyer1', 'sr-new'))); // not priced yet
    await assertFails(setDoc(doc(as('buyer2', 'buyer'), 'paymentRequests/s3'), pay('buyer2', 'sr-quoted')));
  });
  it('yearly plan payments; billing only on plans', async () => {
    await assertSucceeds(setDoc(doc(as('buyer1', 'buyer'), 'paymentRequests/y1'), newPayment('buyer1', { billing: 'year', amountInr: 4999 })));
    await assertFails(setDoc(doc(as('buyer1', 'buyer'), 'paymentRequests/y2'), newPayment('buyer1', { billing: 'week' })));
    await assertFails(setDoc(doc(as('owner1', 'owner'), 'paymentRequests/y3'), newPayment('owner1', { kind: 'featured', planId: null, propertyId: 'p-approved', amountInr: 199, billing: 'year' })));
  });
});

describe('reference data and function-only collections', () => {
  it('anyone reads locations; only admin writes', async () => {
    await assertSucceeds(getDoc(doc(visitor(), 'locations/narayanpet')));
    await assertFails(setDoc(doc(as('owner1', 'owner'), 'locations/x'), { name: { te: 'x', en: 'x' }, level: 'district', parentId: null }));
    await assertSucceeds(setDoc(doc(as('admin1', 'admin'), 'locations/x'), { name: { te: 'x', en: 'x' }, level: 'district', parentId: null }));
  });
  it('subscriptions: dealer reads own, nobody writes from a client', async () => {
    await assertSucceeds(getDoc(doc(as('dealer1', 'dealer'), 'subscriptions/s1')));
    await assertFails(getDoc(doc(as('dealer2', 'dealer'), 'subscriptions/s1')));
    await assertFails(setDoc(doc(as('admin1', 'admin'), 'subscriptions/s2'), { dealerId: 'x' }));
  });
  it('audit logs: admin reads, nobody writes from a client', async () => {
    await assertSucceeds(getDoc(doc(as('admin1', 'admin'), 'auditLogs/a1')));
    await assertFails(getDoc(doc(as('agent1', 'agent'), 'auditLogs/a1')));
    await assertFails(setDoc(doc(as('admin1', 'admin'), 'auditLogs/a2'), { action: 'fake' }));
  });
  it('counters and unknown collections are closed', async () => {
    await assertFails(getDoc(doc(as('admin1', 'admin'), 'counters/properties')));
    await assertFails(setDoc(doc(as('admin1', 'admin'), 'random/x'), { a: 1 }));
  });
});
