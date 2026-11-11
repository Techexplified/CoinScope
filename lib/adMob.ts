import mobileAds, { AdsConsent } from "react-native-google-mobile-ads";

let adsInitPromise: Promise<boolean> | null = null;

export function initializeAds(): Promise<boolean> {
  if (!adsInitPromise) {
    adsInitPromise = (async () => {
      try {
        const consentInfo = await AdsConsent.gatherConsent();

        if (!consentInfo.canRequestAds) {
          return false;
        }

        await mobileAds().initialize();
        return true;
      } catch (error) {
        console.warn("AdMob initialization failed:", error);
        adsInitPromise = null;
        return false;
      }
    })();
  }

  return adsInitPromise;
}
