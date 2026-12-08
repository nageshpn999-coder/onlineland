import { APK_SOURCE, PLAY_URL } from '@/lib/app';

/** onlineland.in/download/onlineland.apk → the current app (Play Store once it is live). */
export function GET() {
  return new Response(null, {
    status: 302,
    headers: { Location: PLAY_URL || APK_SOURCE, 'Cache-Control': 'public, max-age=300' },
  });
}
