import AsyncStorage from "@react-native-async-storage/async-storage";

const ONBOARDING_KEY = "coinscope.onboarding.completed";

/**
 * Set to true if you want the two onboarding screens to appear on EVERY app
 * launch (handy while testing). Leave false to show them only once.
 */
export const SHOW_ONBOARDING_EVERY_LAUNCH = false;

export async function hasCompletedOnboarding(): Promise<boolean> {
  if (SHOW_ONBOARDING_EVERY_LAUNCH) return false;
  try {
    return (await AsyncStorage.getItem(ONBOARDING_KEY)) === "true";
  } catch {
    return false;
  }
}

export async function markOnboardingCompleted(): Promise<void> {
  try {
    await AsyncStorage.setItem(ONBOARDING_KEY, "true");
  } catch {
    // Non-critical: worst case the user sees onboarding again next launch.
  }
}
