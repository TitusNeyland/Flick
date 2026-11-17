import { Linking, Platform } from 'react-native';

import { FlickVision } from '@modules/flick-vision';

import { promoUrl, type PromotedApp } from './crossPromo';

/**
 * Opens the app's App Store page in a sheet inside Flick when possible (Apple's preferred way to
 * promote apps), otherwise its store listing or website in the system browser.
 */
export async function openPromotedApp(app: PromotedApp): Promise<boolean> {
  if (Platform.OS === 'ios' && app.appStoreId && FlickVision) {
    try {
      if ((await FlickVision.showStoreProduct(app.appStoreId)) === 'shown') {
        return true;
      }
    } catch {
      // Fall through to the link.
    }
  }
  try {
    await Linking.openURL(promoUrl(app, Platform.OS));
    return true;
  } catch {
    return false;
  }
}
