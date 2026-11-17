/**
 * Flick promotes one sister app, Kilo. The promo is built into the app: no ad network, no
 * tracking and no network request until the person taps it.
 */
export interface PromotedApp {
  name: string;
  /** Numeric App Store id (App Store Connect → App Information → Apple ID). */
  appStoreId: string | null;
  /** Google Play package name. */
  playPackage: string | null;
  /** Opened when no store listing is configured for the platform. */
  website: string;
}

export const KILO: PromotedApp = {
  name: 'Kilo',
  // Left empty on purpose: every Kilo ad and link in Flick sends people to kilosplit.com.
  // Setting an id here would switch iOS to Kilo's App Store page instead.
  appStoreId: null,
  playPackage: null,
  website: 'https://kilosplit.com',
};

/** Home and Library only show the ad after someone has really used Flick, never on a first launch. */
export const PROMO_MIN_REVIEWED = 30;

/** The ad card can't be dismissed; it shows whenever someone has reviewed enough photos. */
export function shouldShowPromoCard(input: { reviewed: number }): boolean {
  return input.reviewed >= PROMO_MIN_REVIEWED;
}

/** The Home ad carousel moves to the next ad this often. */
export const CAROUSEL_INTERVAL_MS = 10_000;

/** A random ad to open the carousel on, so each launch can start somewhere different. */
export function pickStartAd(count: number, random: () => number = Math.random): number {
  if (count <= 0) {
    return 0;
  }
  return Math.min(count - 1, Math.floor(random() * count));
}

/** The Swipe screen shows a Kilo banner after every this-many swipes. */
export const BANNER_EVERY_SWIPES = 13;
/** How long the banner stays up before sliding away on its own. */
export const BANNER_VISIBLE_MS = 8000;

/** True on the 13th, 26th, 39th… swipe. */
export function isBannerSwipe(swipeCount: number): boolean {
  return swipeCount > 0 && swipeCount % BANNER_EVERY_SWIPES === 0;
}

/** The link to open for a platform, preferring the store listing over the website. */
export function promoUrl(app: PromotedApp, platform: string): string {
  if (platform === 'ios' && app.appStoreId) {
    return `https://apps.apple.com/app/id${app.appStoreId}`;
  }
  if (platform === 'android' && app.playPackage) {
    return `https://play.google.com/store/apps/details?id=${encodeURIComponent(app.playPackage)}`;
  }
  return app.website;
}
