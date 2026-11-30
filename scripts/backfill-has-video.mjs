#!/usr/bin/env node
// Sets properties/{id}.hasVideo for listings saved before the flag existed. Safe to run again.
//   node scripts/backfill-has-video.mjs --project onlineland-dev
import { parseArgs } from 'node:util';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const { values } = parseArgs({ options: { project: { type: 'string' } } });
const ALLOWED = ['onlineland-dev', 'onlineland-prod'];
if (!values.project || (!ALLOWED.includes(values.project) && !values.project.startsWith('demo-'))) {
  console.error(`✘ Refusing project "${values.project ?? ''}". Allowed: ${ALLOWED.join(', ')}`);
  process.exit(1);
}
const db = getFirestore(initializeApp({ projectId: values.project }));
const props = await db.collection('properties').select('hasVideo').get();
let changed = 0;
for (const p of props.docs) {
  const vids = await p.ref.collection('media').where('type', 'in', ['video', 'youtube']).limit(1).get();
  const has = !vids.empty;
  if (p.get('hasVideo') !== has) {
    await p.ref.update({ hasVideo: has });
    changed++;
  }
}
console.log(`✔ ${props.size} listings checked, ${changed} updated`);
