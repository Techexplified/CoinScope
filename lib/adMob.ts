import mobileAds, { AdsConsent } from "react-native-google-mobile-ads";

let initializationPromise: Promise<boolean> | null = null;

export function initializeAds(): Promise<boolean> {
  if (!initializationPromise) {
    initializationPromise = (async () => {
      try {
        const consentInfo = await AdsConsent.gatherConsent();

        if (!consentInfo.canRequestAds) {
          initializationPromise = null;
          return false;
        }

        await mobileAds().initialize();
        return true;
      } catch (error) {
        console.warn("AdMob initialization failed:", error);
        initializationPromise = null;
        return false;
      }
    })();
  }

  return initializationPromise;
}
