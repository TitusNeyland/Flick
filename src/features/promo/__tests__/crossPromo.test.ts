import {
  BANNER_EVERY_SWIPES,
  CAROUSEL_INTERVAL_MS,
  isBannerSwipe,
  pickStartAd,
  KILO,
  PROMO_MIN_REVIEWED,
  promoUrl,
  shouldShowPromoCard,
} from '@/features/promo/crossPromo';

describe('cross-promotion', () => {
  it('raises the swipe banner on every 13th swipe and no other', () => {
    expect(BANNER_EVERY_SWIPES).toBe(13);
    const hits = Array.from({ length: 60 }, (_, index) => index).filter(isBannerSwipe);
    expect(hits).toEqual([13, 26, 39, 52]);
  });

  it('never shows on a first launch', () => {
    expect(shouldShowPromoCard({ reviewed: 0 })).toBe(false);
    expect(shouldShowPromoCard({ reviewed: PROMO_MIN_REVIEWED - 1 })).toBe(false);
  });

  it('shows after real use and keeps showing', () => {
    expect(shouldShowPromoCard({ reviewed: PROMO_MIN_REVIEWED })).toBe(true);
    expect(shouldShowPromoCard({ reviewed: 10_000 })).toBe(true);
  });

  it('starts the carousel on any ad, chosen at random', () => {
    expect(pickStartAd(3, () => 0)).toBe(0);
    expect(pickStartAd(3, () => 0.5)).toBe(1);
    expect(pickStartAd(3, () => 0.9999)).toBe(2);
    expect(pickStartAd(3, () => 1)).toBe(2);
    expect(pickStartAd(0, () => 0.5)).toBe(0);
    expect(CAROUSEL_INTERVAL_MS).toBe(10_000);
  });

  it('links to the store listing when one is configured', () => {
    const app = { ...KILO, appStoreId: '1234567890', playPackage: 'com.example.kilo' };
    expect(promoUrl(app, 'ios')).toBe('https://apps.apple.com/app/id1234567890');
    expect(promoUrl(app, 'android')).toBe('https://play.google.com/store/apps/details?id=com.example.kilo');
  });

  it('falls back to the website without a listing', () => {
    const app = { ...KILO, appStoreId: null, playPackage: null };
    expect(promoUrl(app, 'ios')).toBe(app.website);
    expect(promoUrl(app, 'android')).toBe(app.website);
    expect(promoUrl(app, 'web')).toBe(app.website);
  });
});
