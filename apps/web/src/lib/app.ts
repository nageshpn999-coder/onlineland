/**
 * Where the Android app comes from. Until the app is on Play Store, the signed APK
 * from the android-prod release is used; once NEXT_PUBLIC_PLAY_URL is set, every
 * link (page button and /download/onlineland.apk) goes to Play Store instead.
 */
export const APK_SOURCE =
  'https://github.com/nageshpn999-coder/onlineland/releases/download/android-prod/onlineland.apk';
export const PLAY_URL = process.env.NEXT_PUBLIC_PLAY_URL ?? '';
/** The link we share: on our own domain, so dealers see onlineland.in. */
export const APP_DOWNLOAD_PATH = '/download/onlineland.apk';
